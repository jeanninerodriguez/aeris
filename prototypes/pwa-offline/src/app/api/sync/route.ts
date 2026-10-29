// Endpoint SIMULADO del prototipo. No es el /sync/push real.
// Guarda lo recibido en .data/received.json, descarta op_id repetidos (200 «duplicada») y
// tiene un modo de fallo que guarda la operación y responde 500 (para probar la idempotencia).
// Las fotos no se guardan: solo SHA-256 y tamaño.
import { promises as fs } from "node:fs";
import path from "node:path";

export const dynamic = "force-dynamic";

interface Received {
  op_id: string;
  type: string;
  payload: Record<string, unknown>;
  receivedAt: string;
  answered: number;
  duplicateHits: number;
}
interface State {
  failMode: boolean;
  ops: Received[];
}

const DIR = path.join(process.cwd(), ".data");
const FILE = path.join(DIR, "received.json");
let chain: Promise<unknown> = Promise.resolve();

// Serializa lecturas/escrituras para que dos peticiones a la vez no se pisen.
function locked<T>(fn: () => Promise<T>): Promise<T> {
  const next = chain.then(fn, fn);
  chain = next.catch(() => undefined);
  return next;
}
async function load(): Promise<State> {
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8")) as State;
  } catch {
    return { failMode: false, ops: [] };
  }
}
async function save(s: State) {
  await fs.mkdir(DIR, { recursive: true });
  await fs.writeFile(FILE, JSON.stringify(s, null, 2));
}

export async function GET() {
  const s = await locked(load);
  return Response.json(s);
}

export async function POST(req: Request) {
  let body: { op_id?: unknown; type?: unknown; payload?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "JSON no válido" }, { status: 400 });
  }
  if (typeof body.op_id !== "string" || typeof body.type !== "string") {
    return Response.json({ error: "Falta op_id o type" }, { status: 400 });
  }
  const { op_id, type } = body;
  const payload = (body.payload ?? {}) as Record<string, unknown>;
  return locked(async () => {
    const s = await load();
    const prev = s.ops.find((o) => o.op_id === op_id);
    if (prev) {
      prev.duplicateHits++;
      await save(s);
      return Response.json({ status: "duplicada" });
    }
    const fail = s.failMode;
    s.ops.push({
      op_id,
      type,
      payload,
      receivedAt: new Date().toISOString(),
      answered: fail ? 500 : 200,
      duplicateHits: 0,
    });
    await save(s);
    if (fail) return Response.json({ error: "Fallo simulado" }, { status: 500 });
    return Response.json({ status: "recibida" });
  });
}

// Cambia el modo de fallo: PUT {"failMode": true|false}
export async function PUT(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { failMode?: unknown };
  return locked(async () => {
    const s = await load();
    s.failMode = body.failMode === true;
    await save(s);
    return Response.json({ failMode: s.failMode });
  });
}

// Vacía lo recibido (conserva el modo de fallo).
export async function DELETE() {
  return locked(async () => {
    const s = await load();
    await save({ failMode: s.failMode, ops: [] });
    return Response.json({ ok: true });
  });
}
