import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import {
  classifyLoginResponse,
  classifyLogoutResponse,
  validateLogin,
} from "../src/lib/login.ts";

// Mismas reglas que el esquema generado (min 1, máx 320 y 1024).
const schema = z.object({ email: z.string().min(1).max(320), password: z.string().min(1).max(1024) });

test("valida campos vacíos", () => {
  const { data, errors } = validateLogin({ email: "  ", password: "" }, schema);
  assert.equal(data, undefined);
  assert.deepEqual(errors, { email: "required", password: "required" });
});

test("correo con forma inválida", () => {
  assert.deepEqual(validateLogin({ email: "ana", password: "x" }, schema).errors, { email: "invalid" });
  assert.deepEqual(validateLogin({ email: "a b@c.es", password: "x" }, schema).errors, {
    email: "invalid",
  });
});

test("recorta el correo y no toca la contraseña", () => {
  const { data, errors } = validateLogin({ email: "  ana@demo.test ", password: " pw " }, schema);
  assert.deepEqual(errors, {});
  assert.deepEqual(data, { email: "ana@demo.test", password: " pw " });
});

test("rechaza longitudes por encima del límite de la API", () => {
  const long = "a".repeat(1025);
  assert.equal(validateLogin({ email: "a@b.es", password: long }, schema).errors.password, "invalid");
});

test("200 es éxito", () => {
  assert.equal(classifyLoginResponse(200), "success");
});

test("todo 401 es el mismo error genérico", () => {
  assert.equal(classifyLoginResponse(401, "invalid_credentials"), "invalid_credentials");
  assert.equal(classifyLoginResponse(401), "invalid_credentials");
});

test("422, 429 y 5xx son error de servidor, nunca de credenciales", () => {
  for (const status of [400, 403, 422, 429, 500, 502, 503]) {
    assert.equal(classifyLoginResponse(status, "validation_error"), "server_error", `${status}`);
  }
});

test("logout: 204 y 401 cierran; 403 y 5xx no", () => {
  assert.equal(classifyLogoutResponse(204), "done");
  assert.equal(classifyLogoutResponse(401), "done");
  assert.equal(classifyLogoutResponse(403), "failed");
  assert.equal(classifyLogoutResponse(503), "failed");
});

test("la ayuda al administrador solo sale con el error de credenciales", async () => {
  const { showsAdminHelp } = await import("../src/lib/login.ts");
  assert.equal(showsAdminHelp("invalid_credentials"), true);
  for (const e of ["server_error", "offline", null]) assert.equal(showsAdminHelp(e), false);
});
