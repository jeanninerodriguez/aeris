import Dexie, { type EntityTable } from "dexie";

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
}

export type OpType = "create_wo" | "add_photo";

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

async function sha256Hex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Guarda OT + fotos + operaciones de la cola en una sola transacción. */
export async function saveWorkOrder(customer: string, description: string, files: File[]) {
  const woId = crypto.randomUUID();
  const now = new Date().toISOString();
  const photos: PhotoRecord[] = [];
  for (const f of files) {
    photos.push({
      id: crypto.randomUUID(),
      woId,
      blob: f,
      sha256: await sha256Hex(f),
      size: f.size,
      mime: f.type || "application/octet-stream",
      createdAt: now,
    });
  }
  const base = { woId, attempts: 0, lastError: null, createdAt: now, nextAttemptAt: 0 };
  await db.transaction("rw", db.work_orders, db.photos, db.outbox, async () => {
    await db.work_orders.add({
      id: woId,
      customer,
      description,
      createdAt: now,
      photoCount: files.length,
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
        type: "add_photo",
        payload: { wo_id: woId, photo_id: p.id, sha256: p.sha256, size: p.size, mime: p.mime },
      });
    }
  });
  await log(`OT ${woId.slice(0, 8)} guardada en el móvil con ${photos.length} foto(s)`);
  return woId;
}
