import { describe, expect, test } from "vitest";
import {
  MAX_PHOTOS,
  MIN_PHOTOS,
  canAddPhoto,
  classifyPhotoResponse,
  isPhotoCaptureSupported,
  photosMissingFrom,
  sha256Hex,
} from "@/lib/photos";

const err = (code: string, extra: Record<string, unknown> = {}) => ({
  error: { code, message: "no se enseña", request_id: "r", ...extra },
});

describe("límites", () => {
  test("mínimo 3 y máximo 10", () => {
    expect(MIN_PHOTOS).toBe(3);
    expect(MAX_PHOTOS).toBe(10);
  });

  test("se puede añadir de 0 a 9 fotos; con 10 no", () => {
    for (let count = 0; count < MAX_PHOTOS; count += 1) expect(canAddPhoto(count, true)).toBe(true);
    expect(canAddPhoto(MAX_PHOTOS, true)).toBe(false);
    expect(canAddPhoto(MAX_PHOTOS + 1, true)).toBe(false);
  });

  test("sin permiso de edición (OT firmada, no asignada…) nunca se puede añadir", () => {
    expect(canAddPhoto(0, false)).toBe(false);
  });
});

describe("classifyPhotoResponse · subida", () => {
  test("201 es created y 200 es existing (reintento idempotente)", () => {
    expect(classifyPhotoResponse(201, {}, "upload")).toEqual({ kind: "created" });
    expect(classifyPhotoResponse(200, {}, "upload")).toEqual({ kind: "existing" });
  });

  test.each([
    [409, "photo_limit_reached", "limit_reached"],
    [409, "photos_locked", "locked"],
    [409, "work_order_not_editable", "not_editable"],
    [413, "photo_too_large", "too_large"],
    [422, "invalid_photo_image", "invalid_image"],
    [422, "photo_hash_mismatch", "hash_mismatch"],
    [422, "validation_error", "server_error"],
    [503, "storage_unavailable", "storage_unavailable"],
    [401, "unauthorized", "unauthorized"],
    [403, "forbidden", "forbidden"],
    [404, "work_order_not_found", "not_found"],
    [500, "internal_error", "server_error"],
  ])("%i %s → %s", (status, code, kind) => {
    expect(classifyPhotoResponse(status, err(code), "upload")).toEqual({ kind });
  });

  test("un 409 con un código desconocido es server_error, no un conflicto inventado", () => {
    expect(classifyPhotoResponse(409, err("otra_cosa"), "upload")).toEqual({ kind: "server_error" });
  });

  test("cuerpo que no es JSON: se decide por el estado", () => {
    expect(classifyPhotoResponse(413, undefined, "upload")).toEqual({ kind: "too_large" });
    expect(classifyPhotoResponse(502, undefined, "upload")).toEqual({ kind: "server_error" });
  });
});

describe("classifyPhotoResponse · borrado", () => {
  test("204 es deleted", () => {
    expect(classifyPhotoResponse(204, undefined, "delete")).toEqual({ kind: "deleted" });
  });

  test("404 photo_not_found: la foto ya no está, se trata como borrada", () => {
    expect(classifyPhotoResponse(404, err("photo_not_found"), "delete")).toEqual({ kind: "deleted" });
  });

  test("404 work_order_not_found es not_found", () => {
    expect(classifyPhotoResponse(404, err("work_order_not_found"), "delete")).toEqual({
      kind: "not_found",
    });
  });

  test("409 photos_locked y work_order_not_editable", () => {
    expect(classifyPhotoResponse(409, err("photos_locked"), "delete")).toEqual({ kind: "locked" });
    expect(classifyPhotoResponse(409, err("work_order_not_editable"), "delete")).toEqual({
      kind: "not_editable",
    });
  });
});

describe("photosMissingFrom", () => {
  test("lee photos_count y photos_required del 422", () => {
    expect(
      photosMissingFrom(err("photos_missing", { photos_count: 1, photos_required: 3 })),
    ).toEqual({ count: 1, required: 3 });
  });

  test("0 fotos es un valor válido", () => {
    expect(photosMissingFrom(err("photos_missing", { photos_count: 0, photos_required: 3 }))).toEqual({
      count: 0,
      required: 3,
    });
  });

  test.each([
    ["otro código", err("checklist_incomplete", { photos_count: 1, photos_required: 3 })],
    ["sin cifras", err("photos_missing")],
    ["cifras no numéricas", err("photos_missing", { photos_count: "1", photos_required: 3 })],
    ["cifras negativas", err("photos_missing", { photos_count: -1, photos_required: 3 })],
    ["cifras no enteras", err("photos_missing", { photos_count: 1.5, photos_required: 3 })],
    ["sin cuerpo", undefined],
  ])("%s → null", (_name, body) => {
    expect(photosMissingFrom(body)).toBeNull();
  });
});

describe("sha256Hex", () => {
  test("SHA-256 de «abc» (vector estándar)", async () => {
    const blob = new Blob([new TextEncoder().encode("abc")]);
    expect(await sha256Hex(blob)).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  test("64 caracteres hexadecimales en minúsculas", async () => {
    expect(await sha256Hex(new Blob([new Uint8Array(1000)]))).toMatch(/^[0-9a-f]{64}$/);
  });

  test("sin crypto.subtle (p. ej. http fuera de localhost) lanza en vez de seguir", async () => {
    await expect(sha256Hex(new Blob([new Uint8Array(4)]), null)).rejects.toThrow();
  });
});

describe("isPhotoCaptureSupported", () => {
  const subtle = {} as SubtleCrypto;
  const bitmap = (() => Promise.resolve({})) as unknown as typeof createImageBitmap;

  test("hace falta crypto.subtle y createImageBitmap", () => {
    expect(isPhotoCaptureSupported({ subtle, createImageBitmap: bitmap })).toBe(true);
    expect(isPhotoCaptureSupported({ subtle: undefined, createImageBitmap: bitmap })).toBe(false);
    expect(isPhotoCaptureSupported({ subtle, createImageBitmap: undefined })).toBe(false);
    expect(isPhotoCaptureSupported({ subtle: undefined, createImageBitmap: undefined })).toBe(false);
  });
});
