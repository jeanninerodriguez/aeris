import { test } from "node:test";
import assert from "node:assert/strict";
import { readCsrfToken } from "../src/lib/csrf.ts";

test("lee aeris_csrf entre otras cookies", () => {
  assert.equal(readCsrfToken("NEXT_LOCALE=es; aeris_csrf=abc123; aeris_theme=dark"), "abc123");
});

test("no confunde cookies con nombre parecido", () => {
  assert.equal(readCsrfToken("x_aeris_csrf=no; aeris_csrf2=no"), null);
});

test("sin cookie o vacía devuelve null", () => {
  assert.equal(readCsrfToken(""), null);
  assert.equal(readCsrfToken("aeris_csrf="), null);
});

test("decodifica el valor y conserva los signos =", () => {
  assert.equal(readCsrfToken("aeris_csrf=a%2Fb"), "a/b");
  assert.equal(readCsrfToken("aeris_csrf=abc=="), "abc==");
});
