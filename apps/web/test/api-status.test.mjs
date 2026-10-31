import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveApiStatus } from "../src/lib/api-status.ts";

test("200 es disponible", () => {
  assert.equal(resolveApiStatus({ status: 200 }), "available");
});

test("503 es con problemas", () => {
  assert.equal(resolveApiStatus({ status: 503 }), "degraded");
});

test("cualquier otro código es sin conexión", () => {
  for (const status of [201, 204, 301, 400, 404, 500, 502, 504]) {
    assert.equal(resolveApiStatus({ status }), "unreachable", `código ${status}`);
  }
});

test("un error de red o un timeout es sin conexión", () => {
  assert.equal(resolveApiStatus({ error: new TypeError("fetch failed") }), "unreachable");
  assert.equal(resolveApiStatus({ error: new DOMException("timeout", "TimeoutError") }), "unreachable");
});

test("sin respuesta ni error es sin conexión", () => {
  assert.equal(resolveApiStatus({}), "unreachable");
});
