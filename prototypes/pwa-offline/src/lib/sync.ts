import { db, log, notifyChange, type OutboxOp } from "./db";
import { uploadPhoto } from "./upload";

const REQUEST_TIMEOUT_MS = 8000;
const MAX_BACKOFF_MS = 30000;
let running = false;
let timer: ReturnType<typeof setTimeout> | null = null;

function backoff(attempts: number) {
  return Math.min(1000 * 2 ** (attempts - 1), MAX_BACKOFF_MS);
}

async function sendOp(op: OutboxOp): Promise<{ ok: boolean; detail: string }> {
  if (op.type === "upload_photo") return uploadPhoto(String(op.payload.photo_id));
  let payload = op.payload;
  if (op.type === "add_photo") {
    // Metadatos y medidas de la foto, ya con la clave del objeto subido.
    const p = await db.photos.get(String(op.payload.photo_id));
    if (!p) return { ok: false, detail: "foto no encontrada" };
    payload = {
      wo_id: p.woId, photo_id: p.id, key: p.key, sha256: p.sha256, size: p.size, mime: p.mime,
      originalSize: p.originalSize, quality: p.quality, width: p.width, height: p.height,
      compressMs: p.compressMs, uploadMs: p.uploadMs, capturedAt: p.capturedAt,
      exifBefore: p.exifBefore, exifAfter: p.exifAfter, overTarget: p.overTarget,
    };
  }
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch("/api/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": op.op_id },
      body: JSON.stringify({ op_id: op.op_id, type: op.type, payload }),
      signal: ctrl.signal,
    });
    if (!res.ok) return { ok: false, detail: `HTTP ${res.status}` };
    const body = (await res.json()) as { status?: string };
    return { ok: true, detail: body.status ?? "ok" };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.name : "error de red" };
  } finally {
    clearTimeout(t);
  }
}

function scheduleRetry(ms: number) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void runSync("reintento");
  }, ms);
}

async function drain(reason: string) {
  if (!navigator.onLine) return;
  let sent = 0;
  for (;;) {
    const op = await db.outbox.orderBy("order").first();
    if (!op) break;
    if (sent === 0) await log(`Sincronizando (${reason})`);
    const r = await sendOp(op);
    if (r.ok) {
      await db.outbox.delete(op.order!);
      sent++;
      await log(`${op.type} ${op.op_id.slice(0, 8)}: ${r.detail}`);
      notifyChange();
      continue;
    }
    const attempts = op.attempts + 1;
    const wait = backoff(attempts);
    await db.outbox.update(op.order!, {
      attempts,
      lastError: r.detail,
      nextAttemptAt: Date.now() + wait,
    });
    await log(`${op.type} ${op.op_id.slice(0, 8)} falló (${r.detail}); intento ${attempts}, ` +
      `reintento en ${wait / 1000} s`);
    scheduleRetry(wait);
    return;
  }
  if (sent > 0) await log("Cola vacía: todo enviado");
}

/** Vacía la cola en orden. Si falla una operación se para (mantiene el orden) y reintenta. */
export async function runSync(reason: string) {
  if (running) return;
  running = true;
  try {
    // Web Locks evita que dos pestañas o ventanas vacíen la cola a la vez.
    if (navigator.locks) {
      await navigator.locks.request("aeris-sync", { ifAvailable: true }, async (lock) => {
        if (lock) await drain(reason);
      });
    } else {
      await drain(reason);
    }
  } finally {
    running = false;
    notifyChange();
  }
}

export function startAutoSync() {
  const onOnline = () => {
    void log("Red recuperada");
    void runSync("evento online");
  };
  const onOffline = () => void log("Sin conexión");
  window.addEventListener("online", onOnline);
  window.addEventListener("offline", onOffline);
  void runSync("al abrir");
  return () => {
    window.removeEventListener("online", onOnline);
    window.removeEventListener("offline", onOffline);
  };
}
