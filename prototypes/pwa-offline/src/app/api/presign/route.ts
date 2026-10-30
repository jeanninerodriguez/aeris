// URL prefirmada de PUT para una foto. SOLO PROTOTIPO. La clave la genera el servidor; el cliente
// solo envía la OT y el tamaño. Las credenciales de Garage solo se leen aquí (sin NEXT_PUBLIC_).
import { randomUUID } from "node:crypto";
import { presign } from "@/lib/sigv4";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Empresa ficticia fija del prototipo (en el producto sale del token, nunca del cliente).
const TENANT_ID = "00000000-0000-4000-8000-000000000001";
const EXPIRES_SECONDS = 300;
const MAX_BYTES = 1024 * 1024; // el objetivo es ~300 KB; 1 MiB deja margen a la excepción
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Falta la variable ${name} (arranca con scripts/start.sh)`);
  return v;
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { ot?: unknown; size?: unknown } | null;
  if (!body || typeof body.ot !== "string" || !UUID.test(body.ot)) {
    return Response.json({ error: "OT no válida" }, { status: 400 });
  }
  const size = body.size;
  if (typeof size !== "number" || !Number.isInteger(size) || size < 1 || size > MAX_BYTES) {
    return Response.json({ error: `Tamaño no válido (1 a ${MAX_BYTES} bytes)` }, { status: 400 });
  }

  const key = `${TENANT_ID}/${body.ot.toLowerCase()}/${randomUUID()}.jpg`;
  const headers = { "content-length": String(size), "content-type": "image/jpeg" };
  const url = presign({
    method: "PUT",
    endpoint: process.env.S3_PUBLIC_ENDPOINT || "http://localhost:3900",
    bucket: process.env.S3_PROTO_BUCKET || "aeris-proto",
    key,
    region: env("S3_REGION"),
    accessKeyId: env("S3_ACCESS_KEY_ID"),
    secretAccessKey: env("S3_SECRET_ACCESS_KEY"),
    expiresSeconds: EXPIRES_SECONDS,
    headers,
  });
  return Response.json({ url, key, expiresIn: EXPIRES_SECONDS, contentType: "image/jpeg" });
}
