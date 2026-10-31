import { healthApiV1HealthGet } from "@aeris/api-client/fetch";
import { resolveApiStatus, type ApiStatus } from "./api-status";

const TIMEOUT_MS = 3000;

// API_URL es solo de servidor (sin NEXT_PUBLIC_), sin barra final: la lee la función generada.
// No se devuelve nada del cuerpo ni del error. La función generada no lanza con 503, así que
// el código de estado sigue llegando a resolveApiStatus.
export async function fetchApiStatus(): Promise<ApiStatus> {
  if (!process.env.API_URL) return "unreachable";
  try {
    const response = await healthApiV1HealthGet({
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return resolveApiStatus({ status: response.status });
  } catch (error) {
    return resolveApiStatus({ error });
  }
}
