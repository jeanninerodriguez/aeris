import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canReviewStatus,
  canReviewWorkOrder,
  classifyReviewResponse,
  REVIEW_BLOCKS,
  validateRequestFix,
} from "../src/lib/review-work-order.ts";

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

test("los cuatro bloques desbloqueables son los de la API, en este orden", () => {
  assert.deepEqual([...REVIEW_BLOCKS], ["photos", "measurements", "observations", "materials"]);
});

test("aprobar y subsanar solo en pending_approval", () => {
  assert.equal(canReviewStatus("pending_approval"), true);
  for (const status of ["pending", "assigned", "in_progress", "completed", "cancelled", "", "zzz"]) {
    assert.equal(canReviewStatus(status), false, status);
  }
});

test("revisa quien tiene rol de gerente o administrador y no es el técnico asignado", () => {
  assert.equal(canReviewWorkOrder(["manager"], ME, OTHER), true);
  assert.equal(canReviewWorkOrder(["admin"], ME, OTHER), true);
  assert.equal(canReviewWorkOrder(["manager"], ME, null), true);
  assert.equal(canReviewWorkOrder(["manager"], ME, ME), false, "gerente asignado a su propia OT");
  assert.equal(canReviewWorkOrder(["manager", "technician"], ME, ME), false);
  assert.equal(canReviewWorkOrder(["admin", "technician"], ME, OTHER), true);
  assert.equal(canReviewWorkOrder(["technician"], ME, OTHER), false, "sin rol de gestión");
  assert.equal(canReviewWorkOrder([], ME, OTHER), false);
});

test("subsanación correcta: motivo recortado y bloques en orden canónico, sin repetir", () => {
  const { data, errors } = validateRequestFix({
    reason: "  Faltan fotos del filtro  ",
    unlocked_blocks: ["materials", "photos", "photos"],
  });
  assert.deepEqual(errors, {});
  assert.deepEqual(data, { reason: "Faltan fotos del filtro", unlocked_blocks: ["photos", "materials"] });
});

test("motivo vacío o solo espacios no se envía", () => {
  for (const reason of ["", "   ", "\n\t "]) {
    const { data, errors } = validateRequestFix({ reason, unlocked_blocks: ["photos"] });
    assert.equal(data, undefined, JSON.stringify(reason));
    assert.deepEqual(errors, { reason: "required" }, JSON.stringify(reason));
  }
});

test("motivo de más de 2000 caracteres (ya recortado) no se envía; 2000 sí", () => {
  const long = validateRequestFix({ reason: "a".repeat(2001), unlocked_blocks: ["photos"] });
  assert.equal(long.data, undefined);
  assert.deepEqual(long.errors, { reason: "too_long" });

  const padded = validateRequestFix({ reason: `  ${"a".repeat(2001)}  `, unlocked_blocks: ["photos"] });
  assert.deepEqual(padded.errors, { reason: "too_long" });

  const exact = validateRequestFix({ reason: "a".repeat(2000), unlocked_blocks: ["photos"] });
  assert.deepEqual(exact.errors, {});
  assert.equal(exact.data.reason.length, 2000);

  const paddedExact = validateRequestFix({ reason: ` ${"a".repeat(2000)} `, unlocked_blocks: ["photos"] });
  assert.deepEqual(paddedExact.errors, {});
  assert.equal(paddedExact.data.reason.length, 2000);
});

test("sin ningún bloque no se envía", () => {
  const { data, errors } = validateRequestFix({ reason: "Motivo", unlocked_blocks: [] });
  assert.equal(data, undefined);
  assert.deepEqual(errors, { unlocked_blocks: "required" });
});

test("un bloque desconocido no se acepta", () => {
  const { data, errors } = validateRequestFix({ reason: "Motivo", unlocked_blocks: ["photos", "signature"] });
  assert.equal(data, undefined);
  assert.deepEqual(errors, { unlocked_blocks: "required" });
});

test("motivo y bloques a la vez: un error por campo", () => {
  const { data, errors } = validateRequestFix({ reason: " ", unlocked_blocks: [] });
  assert.equal(data, undefined);
  assert.deepEqual(errors, { reason: "required", unlocked_blocks: "required" });
});

test("clasificador por código HTTP", () => {
  assert.deepEqual(classifyReviewResponse(200, {}), { kind: "ok" });
  assert.deepEqual(classifyReviewResponse(401, {}), { kind: "unauthorized" });
  assert.deepEqual(classifyReviewResponse(403, {}), { kind: "forbidden" });
  assert.deepEqual(classifyReviewResponse(404, {}), { kind: "not_found" });
  assert.deepEqual(classifyReviewResponse(409, {}), { kind: "conflict" });
  assert.deepEqual(classifyReviewResponse(422, {}), { kind: "validation" });
  for (const status of [400, 500, 502, 503]) {
    assert.deepEqual(classifyReviewResponse(status, undefined), { kind: "server_error" }, String(status));
  }
});

test("422 con campos es validación; nunca devuelve el texto de la API", () => {
  const body = {
    error: {
      code: "validation_error",
      message: "SECRETO-DE-LA-API",
      fields: [{ loc: ["body", "reason"], message: "SECRETO-DE-LA-API" }],
    },
  };
  assert.deepEqual(classifyReviewResponse(422, body), { kind: "validation" });
  for (const status of [200, 401, 403, 404, 409, 422, 500]) {
    const outcome = classifyReviewResponse(status, body);
    assert.equal(JSON.stringify(outcome).includes("SECRETO-DE-LA-API"), false, String(status));
  }
});
