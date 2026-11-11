import { test } from "node:test";
import assert from "node:assert/strict";
import { validateInstallation } from "../src/lib/installations.ts";
import { installationSchema, UUID } from "./helpers/schemas.mjs";

const valid = {
  name: "Sede central",
  address_line: "Calle Uría 1",
  postal_code: "",
  city: "",
  province: "",
  building_use: "commercial",
  contact_name: "",
  contact_phone: "",
  access_notes: "",
  contract_text: "",
};

test("nombre y dirección vacíos son required y el uso del edificio es obligatorio", () => {
  const { data, errors } = validateInstallation(
    { ...valid, name: " ", address_line: "", building_use: "" },
    UUID,
    installationSchema,
  );
  assert.equal(data, undefined);
  assert.deepEqual(errors, { name: "required", address_line: "required", building_use: "required" });
});

test("el customer_id sale del argumento (URL), recorta y pasa vacíos a null", () => {
  const { data, errors } = validateInstallation({ ...valid, city: " Oviedo " }, UUID, installationSchema);
  assert.deepEqual(errors, {});
  assert.equal(data.customer_id, UUID);
  assert.equal(data.city, "Oviedo");
  assert.equal(data.province, null);
  assert.equal(data.access_notes, null);
  assert.equal(data.contract_text, null);
});

test("un customer_id que no es UUID no genera datos", () => {
  const { data } = validateInstallation(valid, "abc", installationSchema);
  assert.equal(data, undefined);
});
