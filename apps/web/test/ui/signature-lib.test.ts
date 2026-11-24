import { describe, expect, test } from "vitest";
import { classifyChecklistResponse } from "@/lib/checklist-response";
import { MAX_SIGNATURE_BYTES, canvasScale, classifySignatureResponse, shortHash } from "@/lib/signature";
import { SIGNATURE_HASH, apiError } from "./helpers/signature";

// Contrato nuevo en src/lib/signature.ts:
//  MAX_SIGNATURE_BYTES = 204800 (200 KiB, el límite del servidor ya decodificado)
//  shortHash(hash) = 12 primeros caracteres
//  classifySignatureResponse(status, body): { kind: "created" | "already_signed" | "not_editable" |
//    "invalid_image" | "checklist_incomplete" | "validation" | "unauthorized" | "forbidden" |
//    "not_found" | "server_error" }
// Y en src/lib/checklist-response.ts, classifyChecklistResponse suma
//  { kind: "checklist_locked" } (409) y { kind: "signature_missing" } (422).

describe("signature.ts", () => {
  test("MAX_SIGNATURE_BYTES son 200 KiB exactos", () => {
    expect(MAX_SIGNATURE_BYTES).toBe(200 * 1024);
  });

  test("canvasScale: devicePixelRatio con tope en 2 y mínimo 1", () => {
    expect([0.5, 1, 1.5, 2, 3, 4].map(canvasScale)).toEqual([1, 1, 1.5, 2, 2, 2]);
    expect(canvasScale(Number.NaN)).toBe(1);
  });

  test("shortHash devuelve los 12 primeros caracteres", () => {
    expect(shortHash(SIGNATURE_HASH)).toBe("a1b2c3d4e5f6");
  });

  test.each([
    [201, {}, "created"],
    [409, apiError("already_signed"), "already_signed"],
    [409, apiError("work_order_not_editable"), "not_editable"],
    [422, apiError("invalid_signature_image"), "invalid_image"],
    [422, apiError("checklist_incomplete", { missing_items: [], missing_measurements: [] }), "checklist_incomplete"],
    [422, apiError("validation_error"), "validation"],
    [401, {}, "unauthorized"],
    [403, apiError("forbidden"), "forbidden"],
    [404, apiError("work_order_not_found"), "not_found"],
    [500, {}, "server_error"],
  ])("classifySignatureResponse(%i, …) → %s", (status, body, kind) => {
    expect(classifySignatureResponse(status as number, body).kind).toBe(kind);
  });

  test("nunca devuelve el mensaje de la API", () => {
    expect(JSON.stringify(classifySignatureResponse(422, apiError("invalid_signature_image")))).not.toContain(
      "mensaje técnico",
    );
  });
});

describe("classifyChecklistResponse: casos nuevos", () => {
  test("409 checklist_locked se distingue de un 409 genérico", () => {
    expect(classifyChecklistResponse(409, apiError("checklist_locked")).kind).toBe("checklist_locked");
    expect(classifyChecklistResponse(409, apiError("work_order_not_editable")).kind).toBe("conflict");
    expect(classifyChecklistResponse(409, {}).kind).toBe("conflict");
  });

  test("422 signature_missing se distingue de otros 422", () => {
    expect(classifyChecklistResponse(422, apiError("signature_missing")).kind).toBe("signature_missing");
    expect(
      classifyChecklistResponse(422, apiError("checklist_incomplete", { missing_items: ["a"], missing_measurements: [] })).kind,
    ).toBe("checklist_incomplete");
  });
});

describe("photos_missing en los 422", () => {
  const body = apiError("photos_missing", { photos_count: 1, photos_required: 3 });

  test("classifySignatureResponse lo distingue de otros 422 y trae las cifras", () => {
    expect(classifySignatureResponse(422, body)).toEqual({ kind: "photos_missing", count: 1, required: 3 });
  });

  test("classifyChecklistResponse (submit) también", () => {
    expect(classifyChecklistResponse(422, body)).toEqual({ kind: "photos_missing", count: 1, required: 3 });
  });

  test("con cifras inválidas no se inventa nada: error de servidor / validación", () => {
    const broken = apiError("photos_missing", { photos_count: "1" });
    expect(classifyChecklistResponse(422, broken).kind).toBe("server_error");
    expect(classifySignatureResponse(422, broken).kind).toBe("validation");
  });
});
