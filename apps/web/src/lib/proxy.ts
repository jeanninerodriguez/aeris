// Lógica pura del proxy /api/* (src/app/api/[...path]/route.ts). Sin acceso a Next ni a process.env
// para poder probarla con node --test.

export const ALLOWED_METHODS = ["DELETE", "GET", "PATCH", "POST", "PUT"] as const;

export const FORWARD_REQUEST_HEADERS = [
  "accept",
  "accept-language",
  "content-type",
  "cookie",
  "user-agent",
  "x-csrf-token",
  "x-request-id",
] as const;

const DROP_RESPONSE_HEADERS = new Set([
  "connection",
  "content-encoding",
  "content-length",
  "keep-alive",
  "set-cookie", // se copia aparte, una a una
  "transfer-encoding",
]);

export type ProxyLimits = {
  timeoutMs: number;
  maxRequestBytes: number;
  maxResponseBytes: number;
};

export const DEFAULT_LIMITS: ProxyLimits = {
  timeoutMs: 15_000,
  maxRequestBytes: 1_048_576, // 1 MB
  maxResponseBytes: 10_485_760, // 10 MB
};

function positiveInt(value: string | undefined, fallback: number): number {
  if (value === undefined || !/^\d+$/.test(value.trim())) return fallback;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : fallback;
}

// Límites configurables por entorno; un valor ausente o inválido usa el de por defecto.
export function limitsFromEnv(
  env: Record<string, string | undefined>,
): ProxyLimits {
  return {
    timeoutMs: positiveInt(env.API_PROXY_TIMEOUT_MS, DEFAULT_LIMITS.timeoutMs),
    maxRequestBytes: positiveInt(env.API_PROXY_MAX_REQUEST_BYTES, DEFAULT_LIMITS.maxRequestBytes),
    maxResponseBytes: positiveInt(
      env.API_PROXY_MAX_RESPONSE_BYTES,
      DEFAULT_LIMITS.maxResponseBytes,
    ),
  };
}

export function isAllowedMethod(method: string): boolean {
  return (ALLOWED_METHODS as readonly string[]).includes(method);
}

// Ruta tal como llega (sin decodificar): rechaza «//», barras o puntos codificados y «\».
export function isSafeRawPath(pathname: string): boolean {
  if (pathname.includes("//") || pathname.includes("\\")) return false;
  return !/%(2f|5c|2e)/i.test(pathname);
}

function isSafeSegment(segment: string): boolean {
  if (segment === "" || segment === "." || segment === "..") return false;
  // Una barra, barra invertida, % residual o carácter de control cambiaría el significado de la ruta.
  return !/[/\\%\u0000-\u001f\u007f]/.test(segment);
}

export type TargetResult = { ok: true; url: string } | { ok: false };

// Destino = API_URL + /api/ + segmentos codificados + query. Nunca depende de más datos de la
// petición que los segmentos y la query; se comprueba que el origen no cambia.
export function buildTarget(
  base: string | undefined,
  segments: readonly string[],
  search: string,
): TargetResult {
  if (!base) return { ok: false };
  let baseUrl: URL;
  try {
    baseUrl = new URL(base);
  } catch {
    return { ok: false };
  }
  if (baseUrl.protocol !== "http:" && baseUrl.protocol !== "https:") return { ok: false };
  if (segments.length === 0 || !segments.every(isSafeSegment)) return { ok: false };
  if (search !== "" && !search.startsWith("?")) return { ok: false };

  const prefix = baseUrl.pathname.replace(/\/+$/, "");
  const path = `${prefix}/api/${segments.map(encodeURIComponent).join("/")}`;
  let url: URL;
  try {
    url = new URL(`${baseUrl.origin}${path}${search}`);
  } catch {
    return { ok: false };
  }
  if (url.origin !== baseUrl.origin || !url.pathname.startsWith(`${prefix}/api/`)) {
    return { ok: false };
  }
  return { ok: true, url: url.toString() };
}

export function filterRequestHeaders(source: Headers): Headers {
  const headers = new Headers({ "accept-encoding": "identity" });
  for (const name of FORWARD_REQUEST_HEADERS) {
    const value = source.get(name);
    if (value !== null) headers.set(name, value);
  }
  return headers;
}

// Quita las cabeceras de transporte; cada Set-Cookie se copia sin tocar, en el mismo orden.
export function filterResponseHeaders(source: Headers): Headers {
  const headers = new Headers();
  source.forEach((value, name) => {
    if (!DROP_RESPONSE_HEADERS.has(name.toLowerCase())) headers.set(name, value);
  });
  for (const cookie of source.getSetCookie()) headers.append("set-cookie", cookie);
  return headers;
}

export class BodyTooLargeError extends Error {
  constructor() {
    super("body_too_large");
  }
}

// Lee el cuerpo contando bytes reales. Si Content-Length ya supera el límite, ni lo lee; si no
// hay Content-Length (o miente), corta en cuanto el acumulado lo supera.
export async function readBodyLimited(
  body: ReadableStream<Uint8Array> | null,
  contentLength: string | null,
  maxBytes: number,
): Promise<Uint8Array<ArrayBuffer>> {
  if (contentLength !== null && /^\d+$/.test(contentLength) && Number(contentLength) > maxBytes) {
    await body?.cancel().catch(() => undefined);
    throw new BodyTooLargeError();
  }
  if (!body) return new Uint8Array(0);
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new BodyTooLargeError();
    }
    chunks.push(value);
  }
  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

// Cuerpo de la respuesta: el flujo falla (se corta la conexión) si supera el límite.
export function limitStream(
  stream: ReadableStream<Uint8Array>,
  maxBytes: number,
): ReadableStream<Uint8Array> {
  let total = 0;
  return stream.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        total += chunk.byteLength;
        if (total > maxBytes) controller.error(new BodyTooLargeError());
        else controller.enqueue(chunk);
      },
    }),
  );
}

export type ProxyError = { status: number; code: string };

// Errores estables del proxy (código en error.code, como el resto de la API).
export const ERRORS = {
  notConfigured: { status: 503, code: "api_not_configured" },
  badPath: { status: 400, code: "invalid_path" },
  methodNotAllowed: { status: 405, code: "method_not_allowed" },
  requestTooLarge: { status: 413, code: "request_too_large" },
  responseTooLarge: { status: 502, code: "response_too_large" },
  unreachable: { status: 503, code: "api_unreachable" },
  timeout: { status: 504, code: "api_timeout" },
} as const satisfies Record<string, ProxyError>;

export function classifyFetchError(error: unknown): ProxyError {
  const name = (error as { name?: unknown } | null)?.name;
  return name === "TimeoutError" || name === "AbortError" ? ERRORS.timeout : ERRORS.unreachable;
}
