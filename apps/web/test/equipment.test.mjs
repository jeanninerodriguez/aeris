import { test } from "node:test";
import assert from "node:assert/strict";
import { validateEquipment } from "../src/lib/equipment.ts";
import { equipmentSchema, UUID } from "./helpers/schemas.mjs";

const valid = {
  typology: "wall_split",
  brand: "",
  model: "",
  serial_number: "",
  location: "",
  periodicity_months: "",
};

test("la tipología es obligatoria", () => {
  const { data, errors } = validateEquipment({ ...valid, typology: "" }, UUID, equipmentSchema);
  assert.equal(data, undefined);
  assert.deepEqual(errors, { typology: "required" });
});

test("periodicidad vacía se omite para que mande el valor por defecto de la API", () => {
  const { data, errors } = validateEquipment(valid, UUID, equipmentSchema);
  assert.deepEqual(errors, {});
  assert.equal("periodicity_months" in data, false);
  assert.equal(data.installation_id, UUID);
  assert.equal(data.brand, null);
});

test("periodicidad texto pasa a número entero", () => {
  assert.equal(
    validateEquipment({ ...valid, periodicity_months: " 12 " }, UUID, equipmentSchema).data.periodicity_months,
    12,
  );
  assert.equal(
    validateEquipment({ ...valid, periodicity_months: "1200" }, UUID, equipmentSchema).data.periodicity_months,
    1200,
  );
  assert.equal(
    validateEquipment({ ...valid, periodicity_months: "1" }, UUID, equipmentSchema).data.periodicity_months,
    1,
  );
});

test("periodicidad 0, negativa, decimal, mayor de 1200 o no numérica es invalid", () => {
  for (const value of ["0", "-3", "2.5", "2,5", "1201", "abc", "1e2", "+5"]) {
    const { data, errors } = validateEquipment({ ...valid, periodicity_months: value }, UUID, equipmentSchema);
    assert.equal(data, undefined, value);
    assert.deepEqual(errors, { periodicity_months: "invalid" }, value);
  }
});

test("recorta marca, modelo, serie y ubicación", () => {
  const { data } = validateEquipment(
    { ...valid, brand: " Daikin ", model: "", serial_number: " X1 ", location: " Azotea " },
    UUID,
    equipmentSchema,
  );
  assert.equal(data.brand, "Daikin");
  assert.equal(data.model, null);
  assert.equal(data.serial_number, "X1");
  assert.equal(data.location, "Azotea");
});
