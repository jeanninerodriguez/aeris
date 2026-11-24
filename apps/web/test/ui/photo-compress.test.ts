import { describe, expect, test, vi } from "vitest";
import {
  HARD_LIMIT_BYTES,
  MAX_SIDE_PX,
  PhotoCompressError,
  QUALITIES,
  TARGET_BYTES,
  compressPhoto,
  compressToJpeg,
  fitWithin,
  type CompressEnv,
  type Encode,
} from "@/lib/photo-compress";

// Compresión en el móvil: lado largo ≤1600 px, calidad adaptativa con objetivo ~300 KB y tope duro de
// 512 KB (el del servidor). Se prueba la lógica con un codificador simulado: jsdom no dibuja.

const blobOf = (bytes: number) => new Blob([new Uint8Array(bytes)], { type: "image/jpeg" });

// Codificador simulado: el tamaño sale de una función de (ancho, alto, calidad).
function fakeEncoder(sizeOf: (w: number, h: number, q: number) => number) {
  const calls: Array<{ w: number; h: number; q: number }> = [];
  const encode: Encode = async (w, h, q) => {
    calls.push({ w, h, q });
    return blobOf(sizeOf(w, h, q));
  };
  return { encode, calls };
}

describe("constantes", () => {
  test("objetivo ~300 KB, tope duro 512 KB como el servidor y 1600 px", () => {
    expect(TARGET_BYTES).toBe(300 * 1024);
    expect(HARD_LIMIT_BYTES).toBe(524_288);
    expect(MAX_SIDE_PX).toBe(1600);
  });

  test("las calidades bajan de forma estricta y quedan entre 0 y 1", () => {
    for (let i = 1; i < QUALITIES.length; i += 1) expect(QUALITIES[i]!).toBeLessThan(QUALITIES[i - 1]!);
    expect(QUALITIES[0]!).toBeLessThanOrEqual(1);
    expect(QUALITIES.at(-1)!).toBeGreaterThan(0);
  });
});

describe("fitWithin", () => {
  test("reduce el lado largo a 1600 y conserva la proporción (horizontal y vertical)", () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
  });

  test("nunca amplía una imagen pequeña", () => {
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });

  test("el lado corto nunca baja de 1 px", () => {
    expect(fitWithin(16000, 2, 1600)).toEqual({ width: 1600, height: 1 });
  });
});

describe("compressToJpeg", () => {
  test("si cabe en ~300 KB a la primera calidad, devuelve ese resultado sin más intentos", async () => {
    const { encode, calls } = fakeEncoder(() => 120 * 1024);
    const out = await compressToJpeg({ width: 4000, height: 3000 }, encode);
    expect(out.size).toBe(120 * 1024);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual({ w: 1600, h: 1200, q: QUALITIES[0] });
  });

  test("baja la calidad hasta quedar en ~300 KB, sin tocar las dimensiones", async () => {
    // Cada paso de calidad reduce el tamaño: la calidad 3 es la primera que cabe.
    const { encode, calls } = fakeEncoder((_w, _h, q) => Math.round(q * 450 * 1024));
    const out = await compressToJpeg({ width: 4000, height: 3000 }, encode);
    expect(out.size).toBeLessThanOrEqual(TARGET_BYTES);
    expect(new Set(calls.map((c) => `${c.w}x${c.h}`))).toEqual(new Set(["1600x1200"]));
    // Se queda en la primera calidad que cumple, no baja más de lo necesario.
    expect(calls.at(-1)!.q).toBe(QUALITIES.find((q) => Math.round(q * 450 * 1024) <= TARGET_BYTES));
  });

  test("a la calidad mínima no cabe en 300 KB pero sí en 512 KB: se acepta ese resultado", async () => {
    const { encode, calls } = fakeEncoder(() => 400 * 1024);
    const out = await compressToJpeg({ width: 4000, height: 3000 }, encode);
    expect(out.size).toBe(400 * 1024);
    expect(calls).toHaveLength(QUALITIES.length);
    expect(calls.at(-1)!.q).toBe(QUALITIES.at(-1));
    expect(new Set(calls.map((c) => c.w))).toEqual(new Set([1600])); // sin reducir dimensiones
  });

  test("no cabe en 512 KB ni a la calidad mínima: reduce las dimensiones y reintenta", async () => {
    // El tamaño depende del área: a 1600x1200 sobra, a una escala menor ya cabe.
    const { encode, calls } = fakeEncoder((w, h) => Math.round((w * h) / 3));
    const out = await compressToJpeg({ width: 4000, height: 3000 }, encode);
    expect(out.size).toBeLessThanOrEqual(HARD_LIMIT_BYTES);
    expect(calls.some((c) => c.w < 1600)).toBe(true);
    expect(Math.max(...calls.map((c) => c.w))).toBeLessThanOrEqual(1600);
  });

  test("el resultado nunca supera el tope duro, en ningún caso que se acepte", async () => {
    for (const bytesPerPixel of [0.05, 0.2, 0.4, 0.9]) {
      const { encode } = fakeEncoder((w, h, q) => Math.round(w * h * bytesPerPixel * q));
      const out = await compressToJpeg({ width: 3000, height: 4000 }, encode);
      expect(out.size).toBeLessThanOrEqual(HARD_LIMIT_BYTES);
    }
  });

  test("no cabe aunque se reduzca al mínimo: PhotoCompressError too_large", async () => {
    const { encode } = fakeEncoder(() => HARD_LIMIT_BYTES + 1);
    await expect(compressToJpeg({ width: 4000, height: 3000 }, encode)).rejects.toMatchObject({
      name: "PhotoCompressError",
      code: "too_large",
    });
  });

  test("si el codificador no devuelve imagen (null): PhotoCompressError encode_failed", async () => {
    const encode: Encode = async () => null;
    await expect(compressToJpeg({ width: 100, height: 100 }, encode)).rejects.toMatchObject({
      code: "encode_failed",
    });
  });

  test("dimensiones no válidas: PhotoCompressError decode_failed", async () => {
    const { encode } = fakeEncoder(() => 1000);
    await expect(compressToJpeg({ width: 0, height: 100 }, encode)).rejects.toBeInstanceOf(
      PhotoCompressError,
    );
  });
});

describe("compressPhoto (navegador)", () => {
  function makeEnv(over: { width?: number; height?: number; sizeOf?: () => number } = {}) {
    const bitmap = { width: over.width ?? 4000, height: over.height ?? 3000, close: vi.fn() };
    const drawImage = vi.fn();
    const canvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ({ drawImage, fillRect: vi.fn(), fillStyle: "" })),
      toBlob: vi.fn((...args: [BlobCallback, string?, number?]) =>
        args[0](blobOf(over.sizeOf?.() ?? 100_000)),
      ),
    };
    const createImageBitmap = vi.fn(async () => bitmap);
    return { bitmap, canvas, drawImage, createImageBitmap, env: { createImageBitmap, createCanvas: () => canvas } as unknown as CompressEnv };
  }

  test("pide la orientación al navegador: createImageBitmap(file, { imageOrientation: 'from-image' })", async () => {
    const { createImageBitmap, env } = makeEnv();
    const file = new File([new Uint8Array(10)], "IMG_1.jpg", { type: "image/jpeg" });
    await compressPhoto(file, env);
    expect(createImageBitmap).toHaveBeenCalledTimes(1);
    expect(createImageBitmap).toHaveBeenCalledWith(file, { imageOrientation: "from-image" });
  });

  test("dibuja en el canvas con las dimensiones ya reducidas y pide JPEG", async () => {
    const { canvas, drawImage, bitmap, env } = makeEnv();
    const out = await compressPhoto(new Blob([new Uint8Array(10)]), env);
    expect(canvas.width === 0 || canvas.width <= 1600).toBe(true); // el canvas se libera al final
    expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 1600, 1200);
    expect(canvas.toBlob.mock.calls[0]![1]).toBe("image/jpeg");
    expect(out.type).toBe("image/jpeg");
  });

  test("cierra el ImageBitmap al terminar", async () => {
    const { bitmap, env } = makeEnv();
    await compressPhoto(new Blob([new Uint8Array(10)]), env);
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  test("cierra el ImageBitmap aunque la compresión falle", async () => {
    const { bitmap, env } = makeEnv({ sizeOf: () => HARD_LIMIT_BYTES + 1 });
    await expect(compressPhoto(new Blob([new Uint8Array(10)]), env)).rejects.toMatchObject({
      code: "too_large",
    });
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  test("si el archivo no se puede decodificar: PhotoCompressError decode_failed", async () => {
    const createImageBitmap = vi.fn(async () => {
      throw new DOMException("no es una imagen", "InvalidStateError");
    });
    await expect(
      compressPhoto(new Blob([new Uint8Array(10)]), {
        createImageBitmap,
        createCanvas: () => {
          throw new Error("no debería llegar");
        },
      }),
    ).rejects.toMatchObject({ code: "decode_failed" });
  });
});
