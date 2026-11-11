import { classifyCreateResponse, type ClassifyOptions, type CreateOutcome } from "./create-response.ts";
import { CSRF_HEADER, readCsrfToken } from "./csrf.ts";

export type SubmitDeps = {
  fetch: (url: string, init: RequestInit & { headers: Record<string, string> }) => Promise<Response>;
  readCookie: () => string;
  isOnline: () => boolean;
};

export type SubmitOutcome = CreateOutcome | { kind: "no_session" } | { kind: "offline" };

// Solo rutas del proxy de la propia web, sin saltos de directorio.
function isProxyPath(path: string): boolean {
  return /^\/api\/v1\/[a-z0-9\-/]+$/.test(path) && !path.includes("//") && !path.includes("..");
}

// POST JSON por el proxy con doble envío CSRF. Sin cookie CSRF no se llama a la API. Un fallo de red
// es «sin conexión» si el navegador lo dice, y error de servidor si no.
export async function postJson(
  path: string,
  body: unknown,
  options: ClassifyOptions,
  deps: SubmitDeps,
): Promise<SubmitOutcome> {
  if (!isProxyPath(path)) throw new Error("invalid_path");
  const csrf = readCsrfToken(deps.readCookie());
  if (!csrf) return { kind: "no_session" };

  let response: Response;
  try {
    response = await deps.fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", [CSRF_HEADER]: csrf },
      credentials: "same-origin",
      body: JSON.stringify(body),
    });
  } catch {
    return deps.isOnline() ? { kind: "server_error" } : { kind: "offline" };
  }
  const parsed: unknown = await response.json().catch(() => undefined);
  return classifyCreateResponse(response.status, parsed, options);
}
