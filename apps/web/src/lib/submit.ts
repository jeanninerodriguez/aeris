import { classifyCreateResponse, type ClassifyOptions, type CreateOutcome } from "./create-response.ts";
import { CSRF_HEADER, readCsrfToken } from "./csrf.ts";

export type SubmitDeps = {
  fetch: (url: string, init: RequestInit & { headers: Record<string, string> }) => Promise<Response>;
  readCookie: () => string;
  isOnline: () => boolean;
};

// Respuesta cruda de un POST por el proxy: la clasifica quien llama.
export type RawPostOutcome =
  | { kind: "response"; status: number; body: unknown }
  | { kind: "no_session" }
  | { kind: "offline" }
  | { kind: "network_error" };

export type SubmitOutcome = CreateOutcome | { kind: "no_session" } | { kind: "offline" };

// Solo rutas del proxy de la propia web, sin saltos de directorio.
function isProxyPath(path: string): boolean {
  return /^\/api\/v1\/[a-z0-9\-/]+$/.test(path) && !path.includes("//") && !path.includes("..");
}

// POST (o PUT, con `method`) por el proxy con doble envío CSRF. Sin cookie CSRF no se llama a la API. Un fallo de red es
// «sin conexión» si el navegador lo dice, y error de red si no. Sin `body`, no se envía cuerpo.
export async function postRaw(
  path: string,
  body: unknown,
  deps: SubmitDeps,
  method: "POST" | "PUT" = "POST",
): Promise<RawPostOutcome> {
  if (!isProxyPath(path)) throw new Error("invalid_path");
  const csrf = readCsrfToken(deps.readCookie());
  if (!csrf) return { kind: "no_session" };

  const headers: Record<string, string> = { [CSRF_HEADER]: csrf };
  const init: RequestInit & { headers: Record<string, string> } = {
    method,
    headers,
    credentials: "same-origin",
  };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }

  let response: Response;
  try {
    response = await deps.fetch(path, init);
  } catch {
    return deps.isOnline() ? { kind: "network_error" } : { kind: "offline" };
  }
  const parsed: unknown = await response.json().catch(() => undefined);
  return { kind: "response", status: response.status, body: parsed };
}

// POST JSON de un alta (espera 201).
export async function postJson(
  path: string,
  body: unknown,
  options: ClassifyOptions,
  deps: SubmitDeps,
): Promise<SubmitOutcome> {
  const raw = await postRaw(path, body, deps);
  switch (raw.kind) {
    case "response":
      return classifyCreateResponse(raw.status, raw.body, options);
    case "network_error":
      return { kind: "server_error" };
    default:
      return raw;
  }
}
