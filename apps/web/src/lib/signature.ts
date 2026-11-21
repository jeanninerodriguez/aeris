import { errorOf } from "./create-response.ts";

// Conformidad del cliente: reglas puras (sin React ni Next) para poder probarlas aparte.

// Límite del servidor para el PNG ya decodificado (200 KiB, inclusive).
export const MAX_SIGNATURE_BYTES = 200 * 1024;
export const MAX_SIGNER_LENGTH = 120;
// Escala máxima del bitmap del canvas: más resolución no mejora la firma y engorda el PNG.
export const MAX_CANVAS_SCALE = 2;

export type SignatureOutcome =
  | { kind: "created" }
  | { kind: "already_signed" }
  | { kind: "not_editable" }
  | { kind: "invalid_image" }
  | { kind: "checklist_incomplete" }
  | { kind: "validation" }
  | { kind: "unauthorized" }
  | { kind: "forbidden" }
  | { kind: "not_found" }
  | { kind: "server_error" };

// Clasifica la respuesta del POST de la firma. Nunca devuelve el `message` de la API.
export function classifySignatureResponse(status: number, body: unknown): SignatureOutcome {
  const code = errorOf(body)?.code;
  switch (status) {
    case 201:
      return { kind: "created" };
    case 409:
      if (code === "already_signed") return { kind: "already_signed" };
      return code === "work_order_not_editable" ? { kind: "not_editable" } : { kind: "server_error" };
    case 422:
      if (code === "invalid_signature_image") return { kind: "invalid_image" };
      return code === "checklist_incomplete" ? { kind: "checklist_incomplete" } : { kind: "validation" };
    case 401:
      return { kind: "unauthorized" };
    case 403:
      return { kind: "forbidden" };
    case 404:
      return { kind: "not_found" };
    default:
      return { kind: "server_error" };
  }
}

// Huella abreviada para mostrar: los 12 primeros caracteres.
export function shortHash(hash: string): string {
  return hash.slice(0, 12);
}

// Escala del bitmap: devicePixelRatio, con tope en MAX_CANVAS_SCALE y mínimo 1.
export function canvasScale(devicePixelRatio: number): number {
  const ratio = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.max(1, Math.min(ratio, MAX_CANVAS_SCALE));
}

// Nombre o cargo válido: entre 1 y 120 caracteres una vez recortado.
export function isValidSigner(value: string): boolean {
  const length = value.trim().length;
  return length >= 1 && length <= MAX_SIGNER_LENGTH;
}

// Base64 estricto (sin prefijo «data:») de unos bytes.
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

const INTL_LOCALE = { es: "es-ES", en: "en-GB" } as const;

// Fecha y hora de la conformidad, siempre en Europe/Madrid (es-ES o en-GB según el idioma).
export function formatSignedAt(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale as keyof typeof INTL_LOCALE] ?? "es-ES", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Madrid",
    hourCycle: "h23",
  }).format(new Date(iso));
}
