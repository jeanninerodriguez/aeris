import type { WorkOrderDetail } from "@aeris/api-client/model";
import { errorOf } from "./create-response.ts";

// Reglas puras de las fotos de la OT (sin React ni Next) para poder probarlas aparte.

export const MIN_PHOTOS = 3;
export const MAX_PHOTOS = 10;

// Se puede añadir una foto si la OT es editable y no se ha llegado al máximo.
export function canAddPhoto(count: number, canEdit: boolean): boolean {
  return canEdit && count < MAX_PHOTOS;
}

export type PhotoOutcome =
  | { kind: "created" }
  | { kind: "existing" }
  | { kind: "deleted" }
  | { kind: "limit_reached" }
  | { kind: "locked" }
  | { kind: "not_editable" }
  | { kind: "too_large" }
  | { kind: "invalid_image" }
  | { kind: "hash_mismatch" }
  | { kind: "storage_unavailable" }
  | { kind: "unauthorized" }
  | { kind: "forbidden" }
  | { kind: "not_found" }
  | { kind: "server_error" };

// Clasifica la respuesta de subir (POST) o borrar (DELETE) una foto. Nunca devuelve el `message` de
// la API: la pantalla usa solo sus catálogos.
export function classifyPhotoResponse(
  status: number,
  body: unknown,
  operation: "upload" | "delete",
): PhotoOutcome {
  const code = errorOf(body)?.code;
  switch (status) {
    case 200:
      return operation === "upload" ? { kind: "existing" } : { kind: "server_error" };
    case 201:
      return operation === "upload" ? { kind: "created" } : { kind: "server_error" };
    case 204:
      return operation === "delete" ? { kind: "deleted" } : { kind: "server_error" };
    case 401:
      return { kind: "unauthorized" };
    case 403:
      return { kind: "forbidden" };
    case 404:
      // Borrar una foto que ya no existe deja el mismo resultado que borrarla.
      return operation === "delete" && code === "photo_not_found"
        ? { kind: "deleted" }
        : { kind: "not_found" };
    case 409:
      if (code === "photo_limit_reached") return { kind: "limit_reached" };
      if (code === "photos_locked") return { kind: "locked" };
      return code === "work_order_not_editable" ? { kind: "not_editable" } : { kind: "server_error" };
    case 413:
      return { kind: "too_large" };
    case 422:
      if (code === "invalid_photo_image") return { kind: "invalid_image" };
      return code === "photo_hash_mismatch" ? { kind: "hash_mismatch" } : { kind: "server_error" };
    case 503:
      return { kind: "storage_unavailable" };
    default:
      return { kind: "server_error" };
  }
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

// Cifras del 422 `photos_missing` (submit, firma y aprobación). null si no lo es o vienen mal.
export function photosMissingFrom(body: unknown): { count: number; required: number } | null {
  const error = errorOf(body);
  if (error?.code !== "photos_missing") return null;
  const { photos_count: count, photos_required: required } = error;
  return isCount(count) && isCount(required) ? { count, required } : null;
}

// SHA-256 en hexadecimal de los bytes que se van a enviar. Necesita crypto.subtle, que el navegador
// solo da en contextos seguros (HTTPS o localhost).
export async function sha256Hex(
  blob: Blob,
  subtle: SubtleCrypto | null = globalThis.crypto?.subtle ?? null,
): Promise<string> {
  if (!subtle) throw new Error("crypto_subtle_unavailable");
  const digest = await subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// La captura necesita createImageBitmap y crypto.subtle (p. ej. no existen en http con la IP de la red).
export function isPhotoCaptureSupported(env: {
  subtle: SubtleCrypto | null | undefined;
  createImageBitmap: unknown;
}): boolean {
  return !!env.subtle && typeof env.createImageBitmap === "function";
}

type WorkOrderStatus = WorkOrderDetail["status"];

// Resumen de fotos del gerente. Se muestra mientras se trabaja la OT (en ejecución, que incluye la
// subsanación, pendiente de aprobación) y al finalizar; en cualquier otro estado, solo si hay fotos.
export function showsPhotosSummary(status: WorkOrderStatus, count: number): boolean {
  return status === "in_progress" || status === "pending_approval" || status === "completed" || count > 0;
}

// Aviso «Faltan fotos»: solo cuando aún se pueden añadir o revisar (en ejecución, subsanación incluida,
// y pendiente de aprobación). Nunca en finalizada ni en cancelada. null si no hay que avisar.
export function missingPhotos(
  status: WorkOrderStatus,
  count: number,
): { count: number; required: number } | null {
  if (status !== "in_progress" && status !== "pending_approval") return null;
  return count < MIN_PHOTOS ? { count, required: MIN_PHOTOS } : null;
}
