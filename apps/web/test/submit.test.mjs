import { test } from "node:test";
import assert from "node:assert/strict";
import { postJson } from "../src/lib/submit.ts";

const opts = { fields: ["name"], taxIdConflict: false };

function deps({ cookie = "aeris_csrf=tok%20en; otra=1", online = true, fetchImpl } = {}) {
  const calls = [];
  return {
    calls,
    deps: {
      fetch: async (url, init) => {
        calls.push({ url, init });
        if (fetchImpl) return fetchImpl(url, init);
        return new Response(JSON.stringify({ id: "n1" }), { status: 201 });
      },
      readCookie: () => cookie,
      isOnline: () => online,
    },
  };
}

test("el POST lleva X-CSRF-Token con el valor de aeris_csrf, JSON y same-origin", async () => {
  const { calls, deps: d } = deps();
  const result = await postJson("/api/v1/customers", { name: "A", tax_id: null }, opts, d);
  assert.deepEqual(result, { kind: "created", id: "n1" });
  assert.equal(calls.length, 1);
  const { url, init } = calls[0];
  assert.equal(url, "/api/v1/customers");
  assert.equal(init.method, "POST");
  assert.equal(init.credentials, "same-origin");
  assert.equal(init.headers["X-CSRF-Token"], "tok en");
  assert.equal(init.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(init.body), { name: "A", tax_id: null });
});

test("sin cookie CSRF no se llama a la API", async () => {
  for (const cookie of ["", "otra=1", "aeris_csrf="]) {
    const { calls, deps: d } = deps({ cookie });
    assert.deepEqual(await postJson("/api/v1/customers", {}, opts, d), { kind: "no_session" });
    assert.equal(calls.length, 0);
  }
});

test("rechaza rutas fuera de /api/v1/", async () => {
  const { calls, deps: d } = deps();
  for (const path of ["https://evil.test/api/v1/x", "//evil.test/api/v1/x", "/otra", "/api/v1/../x"]) {
    await assert.rejects(() => postJson(path, {}, opts, d));
  }
  assert.equal(calls.length, 0);
});

test("clasifica la respuesta (409 de NIF)", async () => {
  const { deps: d } = deps({
    fetchImpl: () =>
      new Response(JSON.stringify({ error: { code: "customer_tax_id_exists", message: "x" } }), { status: 409 }),
  });
  assert.deepEqual(await postJson("/api/v1/customers", {}, { ...opts, taxIdConflict: true }, d), {
    kind: "conflict_tax_id",
  });
});

test("cuerpo no JSON en un 500 es server_error", async () => {
  const { deps: d } = deps({ fetchImpl: () => new Response("<html>", { status: 500 }) });
  assert.deepEqual(await postJson("/api/v1/customers", {}, opts, d), { kind: "server_error" });
});

test("fallo de red: offline si no hay conexión, server_error si la hay", async () => {
  const boom = () => {
    throw new TypeError("fetch failed");
  };
  assert.deepEqual(
    await postJson("/api/v1/customers", {}, opts, deps({ online: false, fetchImpl: boom }).deps),
    { kind: "offline" },
  );
  assert.deepEqual(
    await postJson("/api/v1/customers", {}, opts, deps({ online: true, fetchImpl: boom }).deps),
    { kind: "server_error" },
  );
});

import { postRaw } from "../src/lib/submit.ts";

test("postRaw con method PUT: método, CSRF, JSON, same-origin y cuerpo; por defecto sigue siendo POST", async () => {
  const { calls, deps: d } = deps();
  const body = { answers: [], supply_air_temp_c: null };
  const out = await postRaw("/api/v1/work-orders/abc/checklist", body, d, "PUT");
  assert.equal(out.kind, "response");
  const { url, init } = calls[0];
  assert.equal(url, "/api/v1/work-orders/abc/checklist");
  assert.equal(init.method, "PUT");
  assert.equal(init.credentials, "same-origin");
  assert.equal(init.headers["X-CSRF-Token"], "tok en");
  assert.equal(init.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(init.body), body);

  await postRaw("/api/v1/work-orders/abc/checklist", body, d);
  assert.equal(calls[1].init.method, "POST");
});

test("postRaw con PUT sin cookie CSRF no llama a la API", async () => {
  const { calls, deps: d } = deps({ cookie: "" });
  assert.deepEqual(await postRaw("/api/v1/x", {}, d, "PUT"), { kind: "no_session" });
  assert.equal(calls.length, 0);
});
