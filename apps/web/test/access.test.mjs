import { test } from "node:test";
import assert from "node:assert/strict";
import { accessibleAreas, canAccessArea, homePathForRoles } from "../src/lib/access.ts";

test("admin y gerente acceden al panel, no a la app del técnico", () => {
  for (const role of ["admin", "manager"]) {
    assert.equal(canAccessArea([role], "manager"), true);
    assert.equal(canAccessArea([role], "technician"), false);
  }
});

test("el técnico accede solo a su app", () => {
  assert.equal(canAccessArea(["technician"], "technician"), true);
  assert.equal(canAccessArea(["technician"], "manager"), false);
});

test("gerente y técnico acumulados acceden a ambas áreas", () => {
  assert.deepEqual(accessibleAreas(["manager", "technician"]), ["manager", "technician"]);
});

test("sin roles no hay acceso a ninguna área", () => {
  assert.deepEqual(accessibleAreas([]), []);
});

test("inicio por rol", () => {
  assert.equal(homePathForRoles(["technician"]), "/technician");
  assert.equal(homePathForRoles(["admin"]), "/manager");
  assert.equal(homePathForRoles(["technician", "manager"]), "/manager");
  assert.equal(homePathForRoles([]), null);
});
