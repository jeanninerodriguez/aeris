import { test } from "node:test";
import assert from "node:assert/strict";
import { validateNewWorkOrder } from "../src/lib/new-work-order.ts";
import { UUID, workOrderSchema } from "./helpers/schemas.mjs";

const EQ1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const EQ2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const OTHER_INSTALLATION_EQ = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const ALLOWED = [EQ1, EQ2];

const valid = {
  type: "preventive",
  equipment_ids: [EQ1],
  involves_refrigerant: "no",
  has_checklist: "yes",
  criticality: "",
  reason: "",
  description: "",
};

const run = (over = {}, allowed = ALLOWED) =>
  validateNewWorkOrder({ ...valid, ...over }, UUID, allowed, workOrderSchema);

test("envío correcto: cuerpo exacto con booleanos reales y opcionales a null", () => {
  const { data, errors } = run();
  assert.deepEqual(errors, {});
  assert.deepEqual(data, {
    installation_id: UUID,
    type: "preventive",
    equipment_ids: [EQ1],
    involves_refrigerant: false,
    has_checklist: true,
    criticality: null,
    reason: null,
    description: null,
  });
});

test("recorta motivo y descripción y respeta la criticidad elegida", () => {
  const { data } = run({ reason: " Revisión ", description: " Filtros ", criticality: "high" });
  assert.equal(data.reason, "Revisión");
  assert.equal(data.description, "Filtros");
  assert.equal(data.criticality, "high");
});

test("el tipo es obligatorio", () => {
  const { data, errors } = run({ type: "" });
  assert.equal(data, undefined);
  assert.deepEqual(errors, { type: "required" });
});

test("hace falta al menos un equipo", () => {
  const { data, errors } = run({ equipment_ids: [] });
  assert.equal(data, undefined);
  assert.deepEqual(errors, { equipment_ids: "required" });
});

test("refrigerante y checklist son obligatorios y no tienen valor por defecto", () => {
  const { data, errors } = run({ involves_refrigerant: "", has_checklist: "" });
  assert.equal(data, undefined);
  assert.deepEqual(errors, { involves_refrigerant: "required", has_checklist: "required" });
});

test("«sí» y «no» son los únicos valores aceptados en los dos campos sí/no", () => {
  for (const value of ["true", "si", "1", "YES"]) {
    const { data, errors } = run({ involves_refrigerant: value });
    assert.equal(data, undefined, value);
    assert.deepEqual(errors, { involves_refrigerant: "required" }, value);
  }
});

test("un equipo de otra instalación no se puede elegir", () => {
  const { data, errors } = run({ equipment_ids: [EQ1, OTHER_INSTALLATION_EQ] });
  assert.equal(data, undefined);
  assert.deepEqual(errors, { equipment_ids: "invalid" });
});

test("equipos repetidos no pasan", () => {
  const { data, errors } = run({ equipment_ids: [EQ1, EQ1] });
  assert.equal(data, undefined);
  assert.deepEqual(errors, { equipment_ids: "invalid" });
});

test("una criticidad fuera de baja/media/alta es inválida", () => {
  const { data, errors } = run({ criticality: "critical" });
  assert.equal(data, undefined);
  assert.deepEqual(errors, { criticality: "invalid" });
});
