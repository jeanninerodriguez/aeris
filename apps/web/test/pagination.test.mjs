import { test } from "node:test";
import assert from "node:assert/strict";
import { clampPage, offsetFor, pageCount, parsePage, PAGE_SIZE } from "../src/lib/pagination.ts";

test("parsePage devuelve 1 con valores no válidos", () => {
  for (const raw of ["abc", "0", "-3", "2.5", "", "1e2", " ", undefined, ["2", "3"]]) {
    assert.equal(parsePage(raw), 1, String(raw));
  }
});

test("parsePage acepta enteros positivos y limita el máximo que admite la API", () => {
  assert.equal(parsePage("1"), 1);
  assert.equal(parsePage("7"), 7);
  assert.equal(parsePage("99999999999"), 20001); // offset máximo 1 000 000
  assert.ok(offsetFor(parsePage("99999999999")) <= 1_000_000);
});

test("offsetFor y pageCount con 50 por página", () => {
  assert.equal(PAGE_SIZE, 50);
  assert.equal(offsetFor(1), 0);
  assert.equal(offsetFor(3), 100);
  assert.equal(pageCount(0), 1);
  assert.equal(pageCount(50), 1);
  assert.equal(pageCount(51), 2);
  assert.equal(pageCount(101), 3);
});

test("clampPage limita a la última página", () => {
  assert.equal(clampPage(9, 101), 3);
  assert.equal(clampPage(2, 101), 2);
  assert.equal(clampPage(5, 0), 1);
});
