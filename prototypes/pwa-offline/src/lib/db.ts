import Dexie, { type EntityTable } from "dexie";
import type { Compressed } from "./compress";

export interface WorkOrder {
  id: string;
  customer: string;
  description: string;
  createdAt: string;
  photoCount: number;
}

export interface PhotoRecord {
  id: string;
  woId: string;
  blob: Blob;
  sha256: string;
  size: number;
  mime: string;
  createdAt: string;
  /** Prototipo 2: medidas de compresión y estado de la subida (campos sin índice). */
  originalSize?: number;
  quality?: number;
  width?: number;
  height?: number;
  compressMs?: number;
  capturedAt?: string;
  orientation?: number;
  orientedBy?: "navegador" | "manual";
  exifBefore?: boolean;
  exifAfter?: boolean;
  overTarget?: boolean;
  key?: string;
  uploadState?: UploadState;
  uploadMs?: number;
  uploadAttempts?: number;
  uploadError?: string | null;
}

export type UploadState = "pendiente" | "subida" | "error";

export type OpType = "create_wo" | "upload_photo" | "add_photo";

export interface OutboxOp {
  order?: number;
  op_id: string;
  type: OpType;
  woId: string;
  payload: Record<string, unknown>;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  nextAttemptAt: number;
}

export interface LogEntry {
  id?: number;
  at: string;
  msg: string;
}

class ProtoDb extends Dexie {
  work_orders!: EntityTable<WorkOrder, "id">;
  photos!: EntityTable<PhotoRecord, "id">;
  outbox!: EntityTable<OutboxOp, "order">;
  events!: EntityTable<LogEntry, "id">;

  constructor() {
    super("aeris-proto-offline");
    this.version(1).stores({
      work_orders: "id, createdAt",
      photos: "id, woId",
      outbox: "++order, &op_id",
      events: "++id",
    });
    // v2: índice por createdAt en photos (la tabla de fotos ordena por él). Conserva los datos.
    this.version(2).stores({
      work_orders: "id, createdAt",
      photos: "id, woId, createdAt",
      outbox: "++order, &op_id",
      events: "++id",
    });
  }
}

export const db = new ProtoDb();

export function notifyChange() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("aeris-change"));
}

export async function log(msg: string) {
  await db.events.add({ at: new Date().toISOString(), msg });
  const n = await db.events.count();
  if (n > 200) {
    const old = await db.events.orderBy("id").limit(n - 200).primaryKeys();
    await db.events.bulkDelete(old);
  }
  notifyChange();
}

/** Guarda OT + fotos + operaciones de la cola en una sola transacción. */
export async function saveWorkOrder(
  customer: string,
  description: string,
  compressed: Compressed[],
) {
  const woId = crypto.randomUUID();
  const now = new Date().toISOString();
  const photos: PhotoRecord[] = compressed.map((c) => ({
    id: crypto.randomUUID(),
    woId,
    blob: c.blob,
    sha256: c.sha256,
    size: c.finalSize,
    mime: "image/jpeg",
    createdAt: now,
    originalSize: c.originalSize,
    quality: c.quality,
    width: c.width,
    height: c.height,
    compressMs: c.compressMs,
    capturedAt: c.capturedAt,
    orientation: c.orientation,
    orientedBy: c.orientedBy,
    exifBefore: c.exifBefore,
    exifAfter: c.exifAfter,
    overTarget: c.overTarget,
    uploadState: "pendiente",
    uploadAttempts: 0,
    uploadError: null,
  }));
  const base = { woId, attempts: 0, lastError: null, createdAt: now, nextAttemptAt: 0 };
  await db.transaction("rw", db.work_orders, db.photos, db.outbox, async () => {
    await db.work_orders.add({
      id: woId,
      customer,
      description,
      createdAt: now,
      photoCount: photos.length,
    });
    await db.outbox.add({
      ...base,
      op_id: crypto.randomUUID(),
      type: "create_wo",
      payload: { wo_id: woId, customer, description, created_at: now },
    });
    for (const p of photos) {
      await db.photos.add(p);
      await db.outbox.add({
        ...base,
        op_id: crypto.randomUUID(),
        type: "upload_photo",
        payload: { wo_id: woId, photo_id: p.id },
      });
      await db.outbox.add({
        ...base,
        op_id: crypto.randomUUID(),
        type: "add_photo",
        payload: { wo_id: woId, photo_id: p.id },
      });
    }
  });
  await log(`OT ${woId.slice(0, 8)} guardada en el móvil con ${photos.length} foto(s)`);
  return woId;
}
