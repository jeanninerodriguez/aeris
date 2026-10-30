// Descarga cada objeto subido (GET firmado) y compara su SHA-256 con el guardado por la app.
// Lee .data/received.json (add_photo) y ~/aeris/.env.
// Uso: node scripts/verify.mjs [--save]
//   --save  guarda las copias descargadas en .data/verify/ (ignorado por git) e imprime sus
//           dimensiones y si tienen EXIF, para abrirlas desde Windows.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { presign } from "../src/lib/sigv4.ts";

const root = new URL("../../../", import.meta.url);
const env = Object.fromEntries(
  readFileSync(new URL(".env", root), "utf8").split("\n")
    .filter((l) => /^[A-Z0-9_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const endpoint = `http://127.0.0.1:${env.GARAGE_S3_PORT ?? 3900}`;
const bucket = env.S3_PROTO_BUCKET || "aeris-proto";
const state = JSON.parse(readFileSync(new URL("../.data/received.json", import.meta.url), "utf8"));
const photos = state.ops.filter((o) => o.type === "add_photo");
if (!photos.length) { console.log("No hay add_photo en .data/received.json"); process.exit(1); }

const save = process.argv.includes("--save");
const outDir = new URL("../.data/verify/", import.meta.url);
if (save) mkdirSync(outDir, { recursive: true });

/** Dimensiones (marcador SOF) y presencia de EXIF (APP1 «Exif») de un JPEG. */
function inspectJpeg(buf) {
  const info = { width: 0, height: 0, exif: false };
  if (buf.length < 4 || buf.readUInt16BE(0) !== 0xffd8) return null;
  let p = 2;
  while (p + 4 <= buf.length && buf[p] === 0xff) {
    const m = buf[p + 1];
    if (m === 0xda || m === 0xd9) break;
    const len = buf.readUInt16BE(p + 2);
    if (m === 0xe1 && buf.toString("latin1", p + 4, p + 8) === "Exif") info.exif = true;
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) {
      info.height = buf.readUInt16BE(p + 5);
      info.width = buf.readUInt16BE(p + 7);
    }
    p += 2 + len;
  }
  return info;
}

const kb = (n) => (n / 1024).toFixed(0).padStart(5) + " KB";
let bad = 0;
let n = 1;
for (const { payload: p } of photos) {
  const url = presign({
    method: "GET", endpoint, bucket, key: p.key, region: env.S3_REGION,
    accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY, expiresSeconds: 60,
  });
  const res = await fetch(url);
  const buf = Buffer.from(await res.arrayBuffer());
  const hash = createHash("sha256").update(buf).digest("hex");
  const ok = res.ok && hash === p.sha256 && buf.length === p.size;
  if (!ok) bad++;
  let extra = "";
  if (save && res.ok) {
    const name = `${String(n++).padStart(2, "0")}-${p.key.split("/").pop()}`;
    writeFileSync(new URL(name, outDir), buf);
    const j = inspectJpeg(buf);
    extra = `\n    → .data/verify/${name}  ` +
      (j ? `${j.width}x${j.height} px  EXIF ${j.exif ? "SÍ" : "no"}` : "no es un JPEG válido");
  }
  console.log(
    `${ok ? "OK " : "MAL"} ${p.key.slice(-12)}  antes ${kb(p.originalSize)}  después ${kb(p.size)}  ` +
    `q ${p.quality}  compr ${p.compressMs} ms  subida ${p.uploadMs} ms  EXIF ${p.exifBefore ? "sí" : "no"}→${p.exifAfter ? "SÍ" : "no"}` +
    (ok ? "" : `  [HTTP ${res.status}, hash ${hash.slice(0, 8)} vs ${String(p.sha256).slice(0, 8)}]`) + extra,
  );
}
console.log(bad ? `\n${bad} foto(s) con discrepancia` : `\nTodas coinciden (${photos.length})`);
process.exit(bad ? 1 : 0);
