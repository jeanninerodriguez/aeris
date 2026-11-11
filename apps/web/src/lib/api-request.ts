// Parte pura de api-server.ts (sin Next ni process.env) para poder probarla con node --test.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIMEOUT_MS = 10_000;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

// Opciones de cada petición a la API desde el servidor: SOLO la cookie de sesión como cabecera,
// sin caché. La URL la construyen las funciones generadas con API_URL; aquí nunca se toca.
export function requestInit(cookieName: string, token: string): RequestInit {
  return {
    headers: { cookie: `${cookieName}=${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  };
}

export type StatusAction = "ok" | "login" | "not_found" | "throw";

// 401 → /login; 403 y 404 → 404 (no se revela si existe); cualquier otro fallo lanza (error.tsx).
export function actionForStatus(status: number): StatusAction {
  if (status === 200) return "ok";
  if (status === 401) return "login";
  if (status === 403 || status === 404) return "not_found";
  return "throw";
}

// Un id de la URL que no es UUID nunca llega a la API.
export async function callWithUuid<T>(
  id: string,
  call: (id: string) => Promise<T>,
): Promise<{ valid: false } | { valid: true; result: T }> {
  if (!isUuid(id)) return { valid: false };
  return { valid: true, result: await call(id) };
}
