import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyCreateResponse } from "../src/lib/create-response.ts";

const FIELDS = ["name", "tax_id", "contact_email"];
const opts = { fields: FIELDS, taxIdConflict: true };
const err = (code, extra = {}) => ({ error: { code, message: code, request_id: "r1", ...extra } });

test("201 con id es created", () => {
  assert.deepEqual(classifyCreateResponse(201, { id: "abc" }, opts), { kind: "created", id: "abc" });
});

test("201 sin id es server_error", () => {
  assert.deepEqual(classifyCreateResponse(201, {}, opts), { kind: "server_error" });
});

test("409 customer_tax_id_exists es conflict_tax_id solo si la entidad lo admite", () => {
  const body = err("customer_tax_id_exists");
  assert.deepEqual(classifyCreateResponse(409, body, opts), { kind: "conflict_tax_id" });
  assert.deepEqual(classifyCreateResponse(409, body, { fields: FIELDS }), { kind: "server_error" });
});

test("409 con otro código es server_error", () => {
  assert.deepEqual(classifyCreateResponse(409, err("conflict"), opts), { kind: "server_error" });
  assert.deepEqual(classifyCreateResponse(409, undefined, opts), { kind: "server_error" });
});

test("404 es not_found", () => {
  assert.deepEqual(classifyCreateResponse(404, err("customer_not_found"), opts), { kind: "not_found" });
  assert.deepEqual(classifyCreateResponse(404, err("installation_not_found"), opts), { kind: "not_found" });
});

test("422 mapea loc a campos conocidos, ignora desconocidos y no devuelve texto de la API", () => {
  const body = err("validation_error", {
    message: "Datos no válidos.",
    fields: [
      { loc: ["body", "name"], message: "String should have at least 1 character" },
      { loc: ["body", "contact_email"], message: "x" },
      { loc: ["body", "desconocido"], message: "y" },
      { loc: ["query", "name"], message: "z" },
      { loc: [], message: "w" },
      "basura",
    ],
  });
  const result = classifyCreateResponse(422, body, opts);
  assert.deepEqual(result, { kind: "validation", fields: ["name", "contact_email"] });
  assert.equal(JSON.stringify(result).includes("String should"), false);
});

test("422 sin fields o sin campos válidos es error general (fields vacío)", () => {
  assert.deepEqual(classifyCreateResponse(422, err("validation_error"), opts), {
    kind: "validation",
    fields: [],
  });
  assert.deepEqual(
    classifyCreateResponse(422, err("validation_error", { fields: [{ loc: ["body", "otro"] }] }), opts),
    { kind: "validation", fields: [] },
  );
});

test("403 es forbidden y 401 es unauthorized", () => {
  assert.deepEqual(classifyCreateResponse(403, err("forbidden"), opts), { kind: "forbidden" });
  assert.deepEqual(classifyCreateResponse(401, err("unauthorized"), opts), { kind: "unauthorized" });
});

test("5xx, otros códigos y cuerpo no JSON son server_error", () => {
  for (const status of [400, 429, 500, 502, 503]) {
    assert.deepEqual(classifyCreateResponse(status, err("x"), opts), { kind: "server_error" }, `${status}`);
  }
  assert.deepEqual(classifyCreateResponse(502, undefined, opts), { kind: "server_error" });
  assert.deepEqual(classifyCreateResponse(500, "<html>", opts), { kind: "server_error" });
});
