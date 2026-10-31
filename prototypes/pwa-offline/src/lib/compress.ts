// Compresión de fotos en el dispositivo (prototipo 2). Lado largo 1600 px, JPEG, orientación
// aplicada a los píxeles, sin metadatos (el recodificado de canvas no copia EXIF).
export const MAX_SIDE = 1600;
export const TARGET_BYTES = 300 * 1024;
const QUALITIES = [0.8, 0.75, 0.7, 0.65, 0.6];

export interface Compressed {
  blob: Blob;
  sha256: string;
  originalSize: number;
  finalSize: number;
  quality: number;
  width: number;
  height: number;
  compressMs: number;
  /** Instante de captura (File.lastModified), guardado aparte porque el EXIF se pierde. */
  capturedAt: string;
  /** Orientación EXIF del original y cómo se resolvió: «navegador» o «manual». */
  orientation: number;
  orientedBy: "navegador" | "manual";
  exifBefore: boolean;
  exifAfter: boolean;
  overTarget: boolean;
}

export async function sha256Hex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Busca un segmento APP1 «Exif» en la cabecera del JPEG. */
export async function hasExif(blob: Blob): Promise<boolean> {
  const v = new DataView(await blob.slice(0, 256 * 1024).arrayBuffer());
  if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return false;
  let p = 2;
  while (p + 4 <= v.byteLength) {
    if (v.getUint8(p) !== 0xff) return false;
    const marker = v.getUint8(p + 1);
    if (marker === 0xda || marker === 0xd9) return false; // empieza la imagen
    const len = v.getUint16(p + 2);
    if (marker === 0xe1 && p + 10 <= v.byteLength && v.getUint32(p + 4) === 0x45786966) return true;
    p += 2 + len;
  }
  return false;
}

interface JpegHeader {
  width: number;
  height: number;
  /** Etiqueta EXIF 0x0112 (1 a 8); 1 si no hay. */
  orientation: number;
}

/** Dimensiones almacenadas (marcador SOF) y orientación EXIF, leídas de la cabecera del JPEG. */
export async function readJpegHeader(blob: Blob): Promise<JpegHeader | null> {
  const v = new DataView(await blob.slice(0, 256 * 1024).arrayBuffer());
  if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null;
  const h: JpegHeader = { width: 0, height: 0, orientation: 1 };
  let p = 2;
  while (p + 4 <= v.byteLength && v.getUint8(p) === 0xff) {
    const m = v.getUint8(p + 1);
    if (m === 0xda || m === 0xd9) break;
    const len = v.getUint16(p + 2);
    if (m === 0xe1 && p + 18 <= v.byteLength && v.getUint32(p + 4) === 0x45786966) {
      const t = p + 10; // inicio de la cabecera TIFF
      const le = v.getUint16(t) === 0x4949;
      const ifd = t + v.getUint32(t + 4, le);
      if (ifd + 2 <= v.byteLength) {
        const n = v.getUint16(ifd, le);
        for (let i = 0; i < n && ifd + 2 + i * 12 + 12 <= v.byteLength; i++) {
          const e = ifd + 2 + i * 12;
          if (v.getUint16(e, le) === 0x0112) h.orientation = v.getUint16(e + 8, le);
        }
      }
    }
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m) && p + 9 <= v.byteLength) {
      h.height = v.getUint16(p + 5);
      h.width = v.getUint16(p + 7);
    }
    p += 2 + len;
  }
  return h;
}

// Matriz [a, b, c, d, e, f] que lleva los píxeles guardados (w × h) a su posición correcta según
// la etiqueta de orientación EXIF.
function orientationMatrix(o: number, w: number, h: number): number[] {
  switch (o) {
    case 2: return [-1, 0, 0, 1, w, 0];
    case 3: return [-1, 0, 0, -1, w, h];
    case 4: return [1, 0, 0, -1, 0, h];
    case 5: return [0, 1, 1, 0, 0, 0];
    case 6: return [0, 1, -1, 0, h, 0];
    case 7: return [0, -1, -1, 0, h, w];
    case 8: return [0, -1, 1, 0, 0, w];
    default: return [1, 0, 0, 1, 0, 0];
  }
}

/**
 * Quita del JPEG los segmentos APP1 (Exif y XMP) y APP13 (Photoshop/IPTC). Conserva el resto,
 * en particular APP2 (perfil ICC), para no alterar los colores (Display P3 de iOS). Los datos
 * de imagen (desde SOS) se copian tal cual. Si la estructura no es la esperada, devuelve el
 * original sin tocar. Safari añade APP1 y APP13 al recodificar el canvas; Chrome no.
 */
export async function stripMetadata(blob: Blob): Promise<Blob> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return blob;
  const parts: Uint8Array[] = [buf.subarray(0, 2)];
  let p = 2;
  while (p + 4 <= buf.length) {
    if (buf[p] !== 0xff) return blob;
    const m = buf[p + 1];
    if (m === 0xff) { p++; continue; } // relleno
    if (m === 0xda) { parts.push(buf.subarray(p)); break; } // datos de imagen hasta el final
    const end = p + 2 + ((buf[p + 2] << 8) | buf[p + 3]);
    if (m === 0xd9 || end > buf.length) return blob;
    if (m !== 0xe1 && m !== 0xed) parts.push(buf.subarray(p, end));
    p = end;
  }
  if (parts.length < 2) return blob;
  return new Blob(parts as BlobPart[], { type: "image/jpeg" });
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob sin resultado"))),
      "image/jpeg", quality));
}

export async function compressPhoto(file: File): Promise<Compressed> {
  const t0 = performance.now();
  const exifBefore = await hasExif(file);
  const header = await readJpegHeader(file);
  const orientation = header?.orientation ?? 1;
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  // Si el navegador no ha girado el mapa de bits (orientaciones 5 a 8 intercambian ancho y alto),
  // se aplica la orientación a mano. Las orientaciones 2 a 4 no cambian las dimensiones y no se
  // pueden detectar así; se confía en el navegador (Safari 13.1+ y Chrome 81+ las aplican).
  const swapped = orientation >= 5;
  const manual = swapped && header !== null && header.width > 0 &&
    bitmap.width === header.width && bitmap.height === header.height;
  const srcW = bitmap.width;
  const srcH = bitmap.height;
  const dispW = manual ? srcH : srcW;
  const dispH = manual ? srcW : srcH;
  const scale = Math.min(1, MAX_SIDE / Math.max(dispW, dispH));
  const width = Math.round(dispW * scale);
  const height = Math.round(dispH * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Sin contexto 2D");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = "high";
  if (manual) {
    const [a, b, c, d, e, f] = orientationMatrix(orientation, srcW, srcH);
    ctx.setTransform(a * scale, b * scale, c * scale, d * scale, e * scale, f * scale);
    ctx.drawImage(bitmap, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  } else {
    ctx.drawImage(bitmap, 0, 0, width, height);
  }
  bitmap.close();

  let blob: Blob = file;
  let quality = QUALITIES[0];
  for (const q of QUALITIES) {
    quality = q;
    blob = await stripMetadata(await toJpeg(canvas, q));
    if (blob.size <= TARGET_BYTES) break;
  }
  const compressMs = Math.round(performance.now() - t0);
  return {
    blob,
    sha256: await sha256Hex(blob),
    originalSize: file.size,
    finalSize: blob.size,
    quality,
    width,
    height,
    compressMs,
    capturedAt: new Date(file.lastModified).toISOString(),
    orientation,
    orientedBy: manual ? "manual" : "navegador",
    exifBefore,
    exifAfter: await hasExif(blob),
    overTarget: blob.size > TARGET_BYTES,
  };
}
