import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyChecklistResponse } from "../src/lib/checklist-response.ts";

const err = (code, extra = {}) => ({ error: { code, message: "TEXTO SECRETO", request_id: "r", ...extra } });

test("200 ok, 401, 403, 409 y el resto", () => {
  assert.deepEqual(classifyChecklistResponse(200, {}), { kind: "ok" });
  assert.deepEqual(classifyChecklistResponse(401, err("unauthorized")), { kind: "unauthorized" });
  assert.deepEqual(classifyChecklistResponse(403, err("forbidden")), { kind: "forbidden" });
  assert.deepEqual(classifyChecklistResponse(409, err("work_order_not_editable")), { kind: "conflict" });
  for (const s of [400, 429, 500, 502]) {
    assert.deepEqual(classifyChecklistResponse(s, err("x")), { kind: "server_error" });
  }
});

test("404: checklist_not_found frente a 404 genérico", () => {
  assert.deepEqual(classifyChecklistResponse(404, err("checklist_not_found")), { kind: "checklist_not_found" });
  assert.deepEqual(classifyChecklistResponse(404, err("work_order_not_found")), { kind: "not_found" });
  for (const body of [undefined, null, "x", {}, { error: "checklist_not_found" }, []]) {
    assert.deepEqual(classifyChecklistResponse(404, body), { kind: "not_found" });
  }
});

test("422 de campos: solo campos conocidos, sin mensajes", () => {
  const body = err("validation_error", {
    fields: [
      { loc: ["body", "supply_air_temp_c"], message: "TEXTO SECRETO" },
      { loc: ["body", "answers", "0", "observation"], message: "TEXTO SECRETO" },
      { loc: ["body", "inventado"], message: "x" },
      { loc: ["query", "air_speed_ms"], message: "x" },
      { loc: ["body", "supply_air_temp_c"], message: "repetido" },
    ],
  });
  const out = classifyChecklistResponse(422, body);
  assert.deepEqual(out, { kind: "validation", fields: ["supply_air_temp_c", "answers"] });
  assert.ok(!JSON.stringify(out).includes("SECRETO"));
});

test("422 sin cuerpo útil: validation con lista vacía", () => {
  for (const body of [undefined, null, {}, err("validation_error")]) {
    assert.deepEqual(classifyChecklistResponse(422, body), { kind: "validation", fields: [] });
  }
});

test("422 checklist_incomplete con listas válidas", () => {
  const out = classifyChecklistResponse(
    422,
    err("checklist_incomplete", { missing_items: ["filters", "coil"], missing_measurements: ["air_speed_ms"] }),
  );
  assert.deepEqual(out, {
    kind: "checklist_incomplete",
    missingItems: ["filters", "coil"],
    missingMeasurements: ["air_speed_ms"],
  });
  assert.ok(!JSON.stringify(out).includes("SECRETO"));
});

test("422 checklist_incomplete con listas vacías sigue siendo incomplete", () => {
  assert.deepEqual(
    classifyChecklistResponse(422, err("checklist_incomplete", { missing_items: [], missing_measurements: [] })),
    { kind: "checklist_incomplete", missingItems: [], missingMeasurements: [] },
  );
});

test("422 checklist_incomplete con listas malformadas: server_error, sin filtrar nada", () => {
  const bad = [
    {},
    { missing_items: "filters", missing_measurements: [] },
    { missing_items: [], missing_measurements: null },
    { missing_items: ["a", 1], missing_measurements: [] },
    { missing_items: [], missing_measurements: [{ message: "TEXTO SECRETO" }] },
    { missing_items: { 0: "a" }, missing_measurements: [] },
  ];
  for (const extra of bad) {
    const out = classifyChecklistResponse(422, err("checklist_incomplete", extra));
    assert.deepEqual(out, { kind: "server_error" });
  }
});
