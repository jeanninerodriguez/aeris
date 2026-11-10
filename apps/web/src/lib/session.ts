import { cache } from "react";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { meApiV1AuthMeGet } from "@aeris/api-client/fetch";
import type { MeResponse } from "@aeris/api-client/model";
import { MeApiV1AuthMeGetResponse } from "@aeris/api-client/zod";
import {
  canAccessArea,
  homePathForRoles,
  LOGIN_PATH,
  type AreaKey,
} from "./access";

export type Session = MeResponse;

export const SESSION_COOKIE = "aeris_session";
const TIMEOUT_MS = 5000;

// Solo servidor. Reenvía la cookie de sesión opaca a GET /auth/me (API_URL, sin pasar por el
// proxy). El navegador nunca ve el token ni lo guarda en otro sitio. Devuelve null sin sesión
// válida (401); si la API falla de otra forma lanza, para no tratar una caída como «sin sesión».
// `cache` de React evita repetir la consulta dentro de una misma petición.
export const getSession = cache(async (): Promise<Session | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const response = await meApiV1AuthMeGet({
    headers: { cookie: `${SESSION_COOKIE}=${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status === 401) return null;
  // La API solo documenta 200 y 401; cualquier otro código (5xx...) es un fallo, no «sin sesión».
  if (response.status !== 200) throw new Error("session_unavailable");
  return MeApiV1AuthMeGetResponse.parse(response.data);
});

// Guarda: sin sesión → /login.
export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect(LOGIN_PATH);
  return session;
}

// Guarda por rol: sin sesión → /login; con sesión pero sin rol suficiente → 404
// (no se revela que la zona existe).
export async function requireArea(area: AreaKey): Promise<Session> {
  const session = await requireSession();
  if (!canAccessArea(session.roles, area)) notFound();
  return session;
}

// Para /login y /: con sesión, a su inicio por rol.
export async function redirectIfSignedIn(): Promise<void> {
  const session = await getSession();
  const home = session ? homePathForRoles(session.roles) : null;
  if (home) redirect(home);
}
