// Solo lectura: lista los segmentos de cada JPEG indicado y las etiquetas EXIF (IFD0, Exif, GPS).
// Uso: node scripts/inspect-exif.mjs .data/verify/*.jpg
import { readFileSync } from "node:fs";

const TAGS = {
  0x010f: "Make (marca)", 0x0110: "Model (modelo)", 0x0112: "Orientation", 0x0131: "Software",
  0x0132: "DateTime", 0x8769: "→ ExifIFD", 0x8825: "→ GPS IFD (0x8825)", 0x9003: "DateTimeOriginal",
  0x9004: "DateTimeDigitized", 0xa434: "LensModel", 0xa433: "LensMake", 0x829a: "ExposureTime",
  0x829d: "FNumber", 0x8827: "ISO", 0x920a: "FocalLength", 0xa002: "PixelXDimension",
  0xa003: "PixelYDimension", 0x0001: "GPSLatitudeRef", 0x0002: "GPSLatitude", 0x0003: "GPSLongitudeRef",
  0x0004: "GPSLongitude", 0x0005: "GPSAltitudeRef", 0x0006: "GPSAltitude", 0x0007: "GPSTimeStamp",
  0x001d: "GPSDateStamp", 0x927c: "MakerNote",
};
const SIZES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];

const u16 = (b, o, le) => (le ? b.readUInt16LE(o) : b.readUInt16BE(o));
const u32 = (b, o, le) => (le ? b.readUInt32LE(o) : b.readUInt32BE(o));

function ifd(buf, t, off, le, name, out) {
  const n = u16(buf, t + off, le);
  for (let i = 0; i < n; i++) {
    const e = t + off + 2 + i * 12;
    const tag = u16(buf, e, le), type = u16(buf, e + 2, le), count = u32(buf, e + 4, le);
    const bytes = (SIZES[type] ?? 1) * count;
    const at = bytes <= 4 ? e + 8 : t + u32(buf, e + 8, le);
    let val = "";
    if (type === 2) val = JSON.stringify(buf.toString("latin1", at, at + Math.min(count, 40)).replace(/\0+$/, ""));
    else if (type === 3 && count === 1) val = String(u16(buf, at, le));
    else val = `(${bytes} bytes)`;
    out.push(`${name} 0x${tag.toString(16).padStart(4, "0")} ${TAGS[tag] ?? "?"} = ${val}`);
    if (tag === 0x8769 || tag === 0x8825) ifd(buf, t, u32(buf, e + 8, le), le, tag === 0x8825 ? "GPS " : "Exif", out);
  }
}

for (const f of process.argv.slice(2)) {
  const buf = readFileSync(f);
  console.log(`\n== ${f} (${buf.length} bytes)`);
  if (buf.readUInt16BE(0) !== 0xffd8) { console.log("  no es JPEG"); continue; }
  let p = 2;
  while (p + 4 <= buf.length && buf[p] === 0xff) {
    const m = buf[p + 1];
    if (m === 0xda || m === 0xd9) break;
    const len = buf.readUInt16BE(p + 2);
    const id = buf.toString("latin1", p + 4, p + 4 + 12).replace(/[^\x20-\x7e]/g, ".");
    console.log(`  segmento FF${m.toString(16).toUpperCase()} ${len} bytes  «${id}»`);
    if (m === 0xe1 && buf.toString("latin1", p + 4, p + 8) === "Exif") {
      const t = p + 10, le = buf.readUInt16BE(t) === 0x4949, out = [];
      try { ifd(buf, t, u32(buf, t + 4, le), le, "IFD0", out); } catch (e) { out.push("error: " + e.message); }
      out.forEach((l) => console.log("      " + l));
    }
    p += 2 + len;
  }
}
