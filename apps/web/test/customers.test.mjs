import { test } from "node:test";
import assert from "node:assert/strict";
import { validateCustomer } from "../src/lib/customers.ts";
import { customerSchema } from "./helpers/schemas.mjs";

const valid = {
  type: "company",
  name: "Frío Norte",
  tax_id: "",
  contact_name: "",
  contact_phone: "",
  contact_email: "",
  report_language: "es",
};

test("nombre vacío es required", () => {
  const { data, errors } = validateCustomer({ ...valid, name: "   " }, customerSchema);
  assert.equal(data, undefined);
  assert.deepEqual(errors, { name: "required" });
});

test("recorta espacios y convierte vacíos opcionales en null", () => {
  const { data, errors } = validateCustomer(
    { ...valid, name: "  Frío Norte  ", contact_name: " Ana ", tax_id: "  " },
    customerSchema,
  );
  assert.deepEqual(errors, {});
  assert.deepEqual(data, {
    type: "company",
    name: "Frío Norte",
    tax_id: null,
    contact_name: "Ana",
    contact_phone: null,
    contact_email: null,
    report_language: "es",
  });
});

test("correo de contacto con forma inválida es invalid; vacío es válido", () => {
  assert.deepEqual(validateCustomer({ ...valid, contact_email: "ana" }, customerSchema).errors, {
    contact_email: "invalid",
  });
  assert.deepEqual(validateCustomer({ ...valid, contact_email: "a b@c.es" }, customerSchema).errors, {
    contact_email: "invalid",
  });
  assert.deepEqual(validateCustomer({ ...valid, contact_email: " ana@demo.test " }, customerSchema).errors, {});
});

test("tipo e idioma fuera del catálogo son required", () => {
  const { errors } = validateCustomer({ ...valid, type: "", report_language: "" }, customerSchema);
  assert.deepEqual(errors, { type: "required", report_language: "required" });
});
