import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildTarget,
  classifyFetchError,
  BodyTooLargeError,
  filterRequestHeaders,
  filterResponseHeaders,
  isAllowedMethod,
  isSafeRawPath,
  limitsFromEnv,
  limitStream,
  readBodyLimited,
} from "../src/lib/proxy.ts";

const BASE = "http://api.internal:8000";

function streamOf(...parts) {
  return new ReadableStream({
    start(c) {
      for (const p of parts) c.enqueue(new Uint8Array(p));
      c.close();
    },
  });
}

// (1) destino fijo desde API_URL
test("ruta válida: destino bajo API_URL/api/ con la query", () => {
  const r = buildTarget(BASE, ["v1", "auth", "me"], "?a=1");
  assert.deepEqual(r, { ok: true, url: "http://api.internal:8000/api/v1/auth/me?a=1" });
});

test("API_URL con barra final o prefijo", () => {
  assert.equal(buildTarget(`${BASE}/`, ["v1", "x"], "").url, `${BASE}/api/v1/x`);
  assert.equal(buildTarget(`${BASE}/pre/`, ["v1"], "").url, `${BASE}/pre/api/v1`);
});

test("sin API_URL o con API_URL inválida o no http(s), no hay destino", () => {
  assert.equal(buildTarget(undefined, ["v1"], "").ok, false);
  assert.equal(buildTarget("no es url", ["v1"], "").ok, false);
  assert.equal(buildTarget("file:///etc", ["v1"], "").ok, false);
});

// (2) validación de ruta
test("rechaza '.', '..', segmentos vacíos y sin segmentos", () => {
  for (const segs of [[".", "x"], ["v1", ".."], ["v1", "", "x"], [""], []]) {
    assert.equal(buildTarget(BASE, segs, "").ok, false, JSON.stringify(segs));
  }
});

test("rechaza segmentos ya decodificados con barra, barra invertida o %", () => {
  for (const seg of ["a/b", "a\\b", "%2e%2e", "a%2Fb", "x\u0000"]) {
    assert.equal(buildTarget(BASE, ["v1", seg], "").ok, false, seg);
  }
});

test("ruta cruda: '..' codificado, %2F, %5C y doble barra", () => {
  assert.equal(isSafeRawPath("/api/v1/auth/me"), true);
  for (const p of ["/api/%2e%2e/x", "/api/%2E%2E/x", "/api/v1%2Fx", "/api/v1%2fx", "/api/v1%5Cx", "/api//x", "/api/v1\\x"]) {
    assert.equal(isSafeRawPath(p), false, p);
  }
});

test("segmentos con '@', esquema o '//' no cambian el destino", () => {
  for (const seg of ["@evil.com", "evil.com@x", "http:", "https:", "//evil.com", "user:pw@evil.com"]) {
    const r = buildTarget(BASE, ["v1", seg], "");
    if (r.ok) {
      const url = new URL(r.url);
      assert.equal(url.origin, BASE, seg);
      assert.equal(url.username, "");
      assert.ok(url.pathname.startsWith("/api/v1/"), seg);
    }
  }
  assert.equal(buildTarget(BASE, ["//evil.com"], "").ok, false);
});

test("la query debe empezar por '?'", () => {
  assert.equal(buildTarget(BASE, ["v1"], "@evil.com").ok, false);
});

test("método permitido", () => {
  for (const m of ["GET", "POST", "PUT", "PATCH", "DELETE"]) assert.equal(isAllowedMethod(m), true);
  for (const m of ["HEAD", "OPTIONS", "TRACE", "CONNECT", "get"]) assert.equal(isAllowedMethod(m), false);
});

// (3) cabeceras y cookies
test("solo se reenvían las cabeceras de la lista blanca; Cookie intacta", () => {
  const src = new Headers({
    cookie: "aeris_session=abc; aeris_csrf=z",
    "x-csrf-token": "z",
    "content-type": "application/json",
    authorization: "Bearer x",
    host: "evil.com",
    "x-forwarded-for": "1.2.3.4",
    origin: "http://x",
  });
  const out = filterRequestHeaders(src);
  assert.equal(out.get("cookie"), "aeris_session=abc; aeris_csrf=z");
  assert.equal(out.get("x-csrf-token"), "z");
  assert.equal(out.get("content-type"), "application/json");
  assert.equal(out.get("accept-encoding"), "identity");
  for (const n of ["authorization", "host", "x-forwarded-for", "origin"]) assert.equal(out.has(n), false, n);
});

test("varios Set-Cookie vuelven intactos y en orden; se quitan cabeceras de transporte", () => {
  const cookies = [
    "aeris_session=tok; HttpOnly; Secure; SameSite=Lax; Path=/; Expires=Wed, 11 Nov 2026 22:59:00 GMT",
    "aeris_csrf=abc; Secure; SameSite=Lax; Path=/",
  ];
  const src = new Headers({ "content-type": "application/json", "content-length": "5", "transfer-encoding": "chunked" });
  for (const c of cookies) src.append("set-cookie", c);
  const out = filterResponseHeaders(src);
  assert.deepEqual(out.getSetCookie(), cookies);
  assert.equal(out.get("content-type"), "application/json");
  assert.equal(out.has("content-length"), false);
  assert.equal(out.has("transfer-encoding"), false);
});

// (4) límites
test("límites por entorno: valores por defecto y override", () => {
  assert.deepEqual(limitsFromEnv({}), { timeoutMs: 15000, maxRequestBytes: 1048576, maxResponseBytes: 10485760 });
  const l = limitsFromEnv({ API_PROXY_TIMEOUT_MS: "3000", API_PROXY_MAX_REQUEST_BYTES: "10", API_PROXY_MAX_RESPONSE_BYTES: "20" });
  assert.deepEqual(l, { timeoutMs: 3000, maxRequestBytes: 10, maxResponseBytes: 20 });
  assert.equal(limitsFromEnv({ API_PROXY_TIMEOUT_MS: "abc" }).timeoutMs, 15000);
  assert.equal(limitsFromEnv({ API_PROXY_TIMEOUT_MS: "0" }).timeoutMs, 15000);
  assert.equal(limitsFromEnv({ API_PROXY_TIMEOUT_MS: "-5" }).timeoutMs, 15000);
});

test("cuerpo dentro del límite se lee entero", async () => {
  const out = await readBodyLimited(streamOf([1, 2], [3]), null, 3);
  assert.deepEqual([...out], [1, 2, 3]);
});

test("Content-Length excedido: 413 sin leer el cuerpo", async () => {
  let pulled = false;
  const body = new ReadableStream({ pull() { pulled = true; } });
  await assert.rejects(readBodyLimited(body, "100", 10), BodyTooLargeError);
  assert.equal(pulled, false);
});

test("sin Content-Length cuenta bytes reales y corta al pasarse", async () => {
  let produced = 0;
  const body = new ReadableStream({
    pull(c) {
      produced += 4;
      c.enqueue(new Uint8Array(4));
      if (produced > 1000) c.close();
    },
  });
  await assert.rejects(readBodyLimited(body, null, 10), BodyTooLargeError);
  assert.ok(produced < 100, `leyó ${produced} bytes`);
});

test("Content-Length que miente (menor que el real) también se corta", async () => {
  await assert.rejects(readBodyLimited(streamOf([1, 2, 3, 4, 5, 6]), "2", 5), BodyTooLargeError);
});

test("sin cuerpo devuelve vacío", async () => {
  assert.equal((await readBodyLimited(null, null, 5)).byteLength, 0);
});

test("cuerpo de respuesta: pasa dentro del límite y falla al superarlo", async () => {
  const ok = await new Response(limitStream(streamOf([1, 2, 3]), 3)).arrayBuffer();
  assert.equal(ok.byteLength, 3);
  await assert.rejects(new Response(limitStream(streamOf([1, 2], [3, 4]), 3)).arrayBuffer());
});

// errores del proxy
test("API caída → 503 api_unreachable; timeout → 504 api_timeout", async () => {
  assert.deepEqual(classifyFetchError(new TypeError("fetch failed")), { status: 503, code: "api_unreachable" });
  assert.deepEqual(classifyFetchError(new Error("x")), { status: 503, code: "api_unreachable" });
  assert.deepEqual(classifyFetchError(new DOMException("t", "TimeoutError")), { status: 504, code: "api_timeout" });
  // Caso real: fetch contra un puerto cerrado y contra un servidor que no responde.
  await assert.rejects(fetch("http://127.0.0.1:1/", { signal: AbortSignal.timeout(2000) }), (e) => {
    assert.equal(classifyFetchError(e).code, "api_unreachable");
    return true;
  });
  const { createServer } = await import("node:http");
  const server = createServer(() => {});
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    await assert.rejects(fetch(`http://127.0.0.1:${server.address().port}/`, { signal: AbortSignal.timeout(100) }), (e) => {
      assert.deepEqual(classifyFetchError(e), { status: 504, code: "api_timeout" });
      return true;
    });
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
