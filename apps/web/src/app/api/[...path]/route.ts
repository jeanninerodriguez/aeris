import type { NextRequest } from "next/server";
import {
  BodyTooLargeError,
  buildTarget,
  classifyFetchError,
  ERRORS,
  filterRequestHeaders,
  filterResponseHeaders,
  isAllowedMethod,
  isSafeRawPath,
  limitsFromEnv,
  limitStream,
  readBodyLimited,
  type ProxyError,
} from "@/lib/proxy";

// Proxy en ejecución de /api/* hacia la API (mismo origen: las cookies viajan sin CORS).
//
// Por qué no `rewrites()` de next.config: esos destinos se calculan al COMPILAR y quedan fijos en
// routes-manifest.json. La imagen de Docker se construye sin API_URL (llega al arrancar), así que
// un rewrite apuntaría a la URL equivocada. Este handler lee API_URL en cada petición.
//
// Destino fijo (API_URL + /api/ + segmentos validados), solo cabeceras de lista blanca, Cookie y
// Set-Cookie intactas, y límites de tiempo y tamaño por entorno (API_PROXY_*). Lógica en lib/proxy.

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ path: string[] }> };

function fail({ status, code }: ProxyError): Response {
  return Response.json({ error: { code } }, { status });
}

async function proxy(request: NextRequest, { params }: Context): Promise<Response> {
  if (!isAllowedMethod(request.method)) return fail(ERRORS.methodNotAllowed);

  const { path } = await params;
  if (!isSafeRawPath(request.nextUrl.pathname)) return fail(ERRORS.badPath);

  if (!process.env.API_URL) return fail(ERRORS.notConfigured);
  const target = buildTarget(process.env.API_URL, path, request.nextUrl.search);
  if (!target.ok) return fail(ERRORS.badPath);

  const limits = limitsFromEnv(process.env);
  const hasBody = request.method !== "GET";
  let body: Uint8Array<ArrayBuffer> | undefined;
  if (hasBody) {
    try {
      body = await readBodyLimited(
        request.body,
        request.headers.get("content-length"),
        limits.maxRequestBytes,
      );
    } catch (error) {
      if (error instanceof BodyTooLargeError) return fail(ERRORS.requestTooLarge);
      return fail(ERRORS.badPath);
    }
  }

  let upstream: Response;
  try {
    upstream = await fetch(target.url, {
      method: request.method,
      headers: filterRequestHeaders(request.headers),
      body,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(limits.timeoutMs),
    });
  } catch (error) {
    return fail(classifyFetchError(error));
  }

  const declared = upstream.headers.get("content-length");
  if (declared !== null && /^\d+$/.test(declared) && Number(declared) > limits.maxResponseBytes) {
    await upstream.body?.cancel().catch(() => undefined);
    return fail(ERRORS.responseTooLarge);
  }

  const noBody = [101, 204, 205, 304].includes(upstream.status) || upstream.body === null;
  return new Response(noBody ? null : limitStream(upstream.body!, limits.maxResponseBytes), {
    status: upstream.status,
    headers: filterResponseHeaders(upstream.headers),
  });
}

export {
  proxy as DELETE,
  proxy as GET,
  proxy as PATCH,
  proxy as POST,
  proxy as PUT,
};
