// Compresión de las fotos en el móvil, antes de subirlas. Sin dependencias: createImageBitmap y un
// canvas. Regla 7 de CLAUDE.md: lado largo de 1600 px y ~300 KB. El servidor rechaza por encima de
// 512 KB (MAX_PHOTO_BYTES en apps/api/src/aeris/evidence/image.py), que es el tope duro.
//
// La salida es siempre un JPEG nuevo dibujado en un canvas: no conserva EXIF ni GPS. La orientación
// la aplica el navegador al decodificar (imageOrientation: "from-image"), así que el JPEG sale ya
// derecho y sin etiqueta de orientación.

export const MAX_SIDE_PX = 1600;
export const TARGET_BYTES = 300 * 1024;
export const HARD_LIMIT_BYTES = 524_288; // 512 KB, igual que el servidor
// Calidades JPEG que se prueban, de mayor a menor.
export const QUALITIES: readonly number[] = [0.85, 0.75, 0.65, 0.55, 0.45, 0.35];
// Si ni a la calidad mínima cabe en 512 KB, se reducen las dimensiones por este factor.
const SCALE_STEP = 0.8;
const MIN_SIDE_PX = 480;

export type PhotoCompressErrorCode = "decode_failed" | "encode_failed" | "too_large";

export class PhotoCompressError extends Error {
  readonly code: PhotoCompressErrorCode;
  constructor(code: PhotoCompressErrorCode) {
    super(code);
    this.name = "PhotoCompressError";
    this.code = code;
  }
}

// Codifica a JPEG con esas dimensiones y calidad; null si el navegador no pudo.
export type Encode = (width: number, height: number, quality: number) => Promise<Blob | null>;

// Reduce para que el lado largo no pase de maxSide. Nunca amplía y deja el lado corto en 1 px como mínimo.
export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxSide) return { width, height };
  const ratio = maxSide / longest;
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}

// Elige dimensiones y calidad. En cada tamaño prueba las calidades de mayor a menor y se queda con
// la primera que cabe en ~300 KB. Si ninguna cabe pero la de la calidad mínima cabe en 512 KB, la
// acepta. Si ni así, reduce las dimensiones y repite; si llega al mínimo sin caber, falla.
export async function compressToJpeg(
  source: { width: number; height: number },
  encode: Encode,
): Promise<Blob> {
  if (!(source.width >= 1) || !(source.height >= 1)) throw new PhotoCompressError("decode_failed");

  let size = fitWithin(source.width, source.height, MAX_SIDE_PX);
  for (;;) {
    let last: Blob | null = null;
    for (const quality of QUALITIES) {
      const blob = await encode(size.width, size.height, quality);
      if (!blob || blob.size === 0) throw new PhotoCompressError("encode_failed");
      if (blob.size <= TARGET_BYTES) return blob;
      last = blob;
    }
    if (last && last.size <= HARD_LIMIT_BYTES) return last;

    const longest = Math.max(size.width, size.height);
    if (longest <= MIN_SIDE_PX) throw new PhotoCompressError("too_large");
    size = fitWithin(size.width, size.height, Math.max(MIN_SIDE_PX, Math.floor(longest * SCALE_STEP)));
  }
}

type CanvasLike = Pick<HTMLCanvasElement, "width" | "height" | "getContext" | "toBlob">;

export type CompressEnv = {
  createImageBitmap: (image: Blob, options: ImageBitmapOptions) => Promise<ImageBitmap>;
  createCanvas: () => CanvasLike;
};

function defaultEnv(): CompressEnv {
  return {
    createImageBitmap: (image, options) => globalThis.createImageBitmap(image, options),
    createCanvas: () => document.createElement("canvas"),
  };
}

// Foto del móvil → JPEG de 1600 px como máximo y, a ser posible, ~300 KB. Cierra el ImageBitmap y
// libera el canvas siempre, también cuando falla.
export async function compressPhoto(file: Blob, env: CompressEnv = defaultEnv()): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await env.createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new PhotoCompressError("decode_failed");
  }

  const canvas = env.createCanvas();
  try {
    const encode: Encode = (width, height, quality) =>
      new Promise((resolve) => {
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        if (!context) {
          resolve(null);
          return;
        }
        context.drawImage(bitmap, 0, 0, width, height);
        canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality);
      });
    return await compressToJpeg({ width: bitmap.width, height: bitmap.height }, encode);
  } finally {
    bitmap.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}
