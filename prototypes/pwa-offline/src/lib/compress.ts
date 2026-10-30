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

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob sin resultado"))),
      "image/jpeg", quality));
}

export async function compressPhoto(file: File): Promise<Compressed> {
  const t0 = performance.now();
  const exifBefore = await hasExif(file);
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Sin contexto 2D");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  let blob: Blob = file;
  let quality = QUALITIES[0];
  for (const q of QUALITIES) {
    quality = q;
    blob = await toJpeg(canvas, q);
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
    exifBefore,
    exifAfter: await hasExif(blob),
    overTarget: blob.size > TARGET_BYTES,
  };
}
