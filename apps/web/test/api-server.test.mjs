import { test } from "node:test";
import assert from "node:assert/strict";
import { actionForStatus, callWithUuid, isUuid, requestInit } from "../src/lib/api-request.ts";
import { UUID } from "./helpers/schemas.mjs";

test("las opciones reenvían solo la cookie de sesión y no cachean", () => {
  const init = requestInit("aeris_session", "tok123");
  assert.deepEqual(init.headers, { cookie: "aeris_session=tok123" });
  assert.deepEqual(Object.keys(init.headers), ["cookie"]);
  assert.equal(init.cache, "no-store");
  assert.equal(init.method, undefined);
});

test("isUuid acepta UUID y rechaza todo lo demás", () => {
  assert.equal(isUuid(UUID), true);
  for (const v of ["", "abc", "../x", `${UUID}/x`, `${UUID}?a=1`, " " + UUID, undefined, 5, null, ["a"]]) {
    assert.equal(isUuid(v), false, String(v));
  }
});

test("un id que no es UUID no llega a llamar a la API", async () => {
  let calls = 0;
  const call = async () => {
    calls += 1;
    return "x";
  };
  for (const bad of ["abc", "../../auth/me", `${UUID}%2f..`, ""]) {
    assert.deepEqual(await callWithUuid(bad, call), { valid: false });
  }
  assert.equal(calls, 0);
  assert.deepEqual(await callWithUuid(UUID, async (id) => id), { valid: true, result: UUID });
});

test("acciones por estado: 401 login, 403 y 404 no encontrado, otros lanzan", () => {
  assert.equal(actionForStatus(200), "ok");
  assert.equal(actionForStatus(401), "login");
  assert.equal(actionForStatus(403), "not_found");
  assert.equal(actionForStatus(404), "not_found");
  for (const s of [400, 422, 429, 500, 502]) assert.equal(actionForStatus(s), "throw", String(s));
});
