import { resolveApiStatus, type ApiStatus } from "./api-status";

const TIMEOUT_MS = 3000;

// API_URL es solo de servidor (sin NEXT_PUBLIC_). No se devuelve nada del cuerpo ni del error.
export async function fetchApiStatus(): Promise<ApiStatus> {
  const baseUrl = process.env.API_URL;
  if (!baseUrl) return "unreachable";
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}/api/v1/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return resolveApiStatus({ status: response.status });
  } catch (error) {
    return resolveApiStatus({ error });
  }
}
