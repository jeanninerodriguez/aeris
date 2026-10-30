// Subida de una foto con URL prefirmada. La llama la cola (sync.ts); si falla, la cola reintenta
// con backoff. Estado por foto en Dexie: pendiente / subida / error.
import { db, log, notifyChange } from "./db";

const PRESIGN_TIMEOUT_MS = 8000;
const PUT_TIMEOUT_MS = 60000;

async function fail(photoId: string, attempts: number, detail: string) {
  await db.photos.update(photoId, { uploadState: "error", uploadAttempts: attempts, uploadError: detail });
  notifyChange();
  return { ok: false, detail };
}

export async function uploadPhoto(photoId: string): Promise<{ ok: boolean; detail: string }> {
  const photo = await db.photos.get(photoId);
  if (!photo) return { ok: false, detail: "foto no encontrada" };
  if (photo.uploadState === "subida") return { ok: true, detail: "ya subida" };
  const attempts = (photo.uploadAttempts ?? 0) + 1;

  let url: string;
  let key: string;
  try {
    const r = await fetch("/api/presign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ot: photo.woId, size: photo.blob.size }),
      signal: AbortSignal.timeout(PRESIGN_TIMEOUT_MS),
    });
    if (!r.ok) return fail(photoId, attempts, `presign HTTP ${r.status}`);
    ({ url, key } = (await r.json()) as { url: string; key: string });
  } catch (e) {
    return fail(photoId, attempts, `presign ${e instanceof Error ? e.name : "error de red"}`);
  }

  const t0 = performance.now();
  try {
    // Content-Length lo pone el navegador con el tamaño real del Blob (va firmado).
    const r = await fetch(url, {
      method: "PUT",
      headers: { "Content-Type": "image/jpeg" },
      body: photo.blob,
      signal: AbortSignal.timeout(PUT_TIMEOUT_MS),
    });
    if (!r.ok) return fail(photoId, attempts, `PUT HTTP ${r.status}`);
  } catch (e) {
    return fail(photoId, attempts, `PUT ${e instanceof Error ? e.name : "error de red"}`);
  }
  const uploadMs = Math.round(performance.now() - t0);
  await db.photos.update(photoId, {
    key, uploadMs, uploadState: "subida", uploadAttempts: attempts, uploadError: null,
  });
  await log(`Foto ${photoId.slice(0, 8)} subida en ${uploadMs} ms (${key.slice(-12)})`);
  return { ok: true, detail: `subida ${uploadMs} ms` };
}
