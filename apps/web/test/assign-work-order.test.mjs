import { test } from "node:test";
import assert from "node:assert/strict";
import { canAssign, classifyAssignResponse, validateAssign } from "../src/lib/assign-work-order.ts";

const TECH = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const OTHER = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

test("Asignar solo en los estados que admite la API: pending y assigned", () => {
  assert.equal(canAssign("pending"), true);
  assert.equal(canAssign("assigned"), true);
  for (const status of ["in_progress", "pending_approval", "completed", "cancelled", "", "zzz"]) {
    assert.equal(canAssign(status), false, status);
  }
});

test("envío correcto: la fecha viaja como texto YYYY-MM-DD, sin pasar por Date", () => {
  const { data, errors } = validateAssign({ technician_id: TECH, scheduled_date: "2026-11-30" }, [TECH]);
  assert.deepEqual(errors, {});
  assert.deepEqual(data, { technician_id: TECH, scheduled_date: "2026-11-30" });
  assert.equal(JSON.stringify(data), '{"technician_id":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","scheduled_date":"2026-11-30"}');
});

test("fechas de borde (1 de enero, 31 de diciembre, 29 de febrero bisiesto) llegan intactas", () => {
  for (const date of ["2026-01-01", "2026-12-31", "2028-02-29"]) {
    const { data, errors } = validateAssign({ technician_id: TECH, scheduled_date: date }, [TECH]);
    assert.deepEqual(errors, {}, date);
    assert.equal(data.scheduled_date, date);
  }
});

test("sin fecha no hay envío", () => {
  const { data, errors } = validateAssign({ technician_id: TECH, scheduled_date: "" }, [TECH]);
  assert.equal(data, undefined);
  assert.deepEqual(errors, { scheduled_date: "required" });
});

test("sin técnico no hay envío", () => {
  const { data, errors } = validateAssign({ technician_id: "", scheduled_date: "2026-11-30" }, [TECH]);
  assert.equal(data, undefined);
  assert.deepEqual(errors, { technician_id: "required" });
});

test("fecha con forma o calendario inválido es invalid", () => {
  for (const date of ["30/11/2026", "2026-13-01", "2026-02-29", "2026-11-31", "2026-1-5", " 2026-11-30", "x"]) {
    const { data, errors } = validateAssign({ technician_id: TECH, scheduled_date: date }, [TECH]);
    assert.equal(data, undefined, date);
    assert.deepEqual(errors, { scheduled_date: "invalid" }, date);
  }
});

test("un técnico que no está en la lista de activos no se acepta", () => {
  const { data, errors } = validateAssign({ technician_id: OTHER, scheduled_date: "2026-11-30" }, [TECH]);
  assert.equal(data, undefined);
  assert.deepEqual(errors, { technician_id: "invalid" });
});

test("clasificador del assign (propio, sin tocar el de «Iniciar»)", () => {
  assert.deepEqual(classifyAssignResponse(200, {}), { kind: "ok" });
  assert.deepEqual(classifyAssignResponse(401, {}), { kind: "unauthorized" });
  assert.deepEqual(classifyAssignResponse(403, {}), { kind: "forbidden" });
  assert.deepEqual(classifyAssignResponse(404, {}), { kind: "not_found" });
  assert.deepEqual(classifyAssignResponse(409, {}), { kind: "conflict" });
  assert.deepEqual(classifyAssignResponse(500, {}), { kind: "server_error" });
  assert.deepEqual(classifyAssignResponse(502, undefined), { kind: "server_error" });
});

test("422 invalid_technician se distingue del 422 de campos", () => {
  assert.deepEqual(classifyAssignResponse(422, { error: { code: "invalid_technician" } }), {
    kind: "invalid_technician",
  });
  assert.deepEqual(
    classifyAssignResponse(422, {
      error: {
        code: "validation_error",
        fields: [
          { loc: ["body", "scheduled_date"], message: "x" },
          { loc: ["body", "technician_id"], message: "x" },
          { loc: ["body", "otro"], message: "x" },
        ],
      },
    }),
    { kind: "validation", fields: ["scheduled_date", "technician_id"] },
  );
  assert.deepEqual(classifyAssignResponse(422, {}), { kind: "validation", fields: [] });
});
