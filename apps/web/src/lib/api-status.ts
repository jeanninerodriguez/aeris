export type ApiStatus = "available" | "degraded" | "unreachable";

// Solo 200 y 503 son respuestas esperadas de /health; todo lo demás cuenta como sin conexión.
export function resolveApiStatus(result: { status?: number; error?: unknown }): ApiStatus {
  if (result.error !== undefined) return "unreachable";
  if (result.status === 200) return "available";
  if (result.status === 503) return "degraded";
  return "unreachable";
}
