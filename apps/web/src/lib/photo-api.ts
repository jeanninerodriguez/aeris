import { CSRF_HEADER, readCsrfToken } from "./csrf.ts";
import { isUuid } from "./api-request.ts";
import type { RawPostOutcome, SubmitDeps } from "./submit.ts";

// Subida y borrado de fotos por el proxy de la propia web (/api/v1/...), con doble envío CSRF. Las
// funciones generadas de @aeris/api-client usan API_URL y solo valen en el servidor; aquí se
// reutilizan sus tipos (PhotoOut, el cuerpo multipart) y se llama a la misma ruta desde el navegador.

function photosPath(workOrderId: string): string {
  if (!isUuid(workOrderId)) throw new Error("invalid_path");
  return `/api/v1/work-orders/${workOrderId}/photos`;
}

async function send(
  path: string,
  init: RequestInit,
  deps: SubmitDeps,
): Promise<RawPostOutcome> {
  const csrf = readCsrfToken(deps.readCookie());
  if (!csrf) return { kind: "no_session" };
  const headers: Record<string, string> = { [CSRF_HEADER]: csrf };
  let response: Response;
  try {
    // Sin Content-Type: el navegador pone el de multipart con su boundary.
    response = await deps.fetch(path, { ...init, headers, credentials: "same-origin" });
  } catch {
    return deps.isOnline() ? { kind: "network_error" } : { kind: "offline" };
  }
  const parsed: unknown = await response.json().catch(() => undefined);
  return { kind: "response", status: response.status, body: parsed };
}

export type PhotoUpload = { file: Blob; sha256: string; capturedAt?: string };

export function uploadPhoto(
  workOrderId: string,
  upload: PhotoUpload,
  deps: SubmitDeps,
): Promise<RawPostOutcome> {
  const form = new FormData();
  form.append("file", upload.file, "photo.jpg");
  form.append("sha256", upload.sha256);
  if (upload.capturedAt) form.append("captured_at", upload.capturedAt);
  return send(photosPath(workOrderId), { method: "POST", body: form }, deps);
}

export function deletePhoto(
  workOrderId: string,
  photoId: string,
  deps: SubmitDeps,
): Promise<RawPostOutcome> {
  if (!isUuid(photoId)) throw new Error("invalid_path");
  return send(`${photosPath(workOrderId)}/${photoId}`, { method: "DELETE" }, deps);
}
