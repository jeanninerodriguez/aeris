export const CSRF_COOKIE = "aeris_csrf";
export const CSRF_HEADER = "X-CSRF-Token";

// Lee la cookie CSRF (legible por JS, doble envío) de una cadena tipo document.cookie.
export function readCsrfToken(cookieString: string): string | null {
  for (const part of cookieString.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() !== CSRF_COOKIE) continue;
    const raw = part.slice(index + 1).trim();
    if (raw === "") return null;
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return null;
}
