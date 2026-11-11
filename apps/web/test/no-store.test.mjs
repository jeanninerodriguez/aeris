import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const WEB = new URL("..", import.meta.url).pathname;
const MANAGER = join(WEB, "src/app/(app)/manager");

function pages(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...pages(full));
    else if (name === "page.tsx") out.push(full);
  }
  return out;
}

// Una página lee datos de la empresa si importa el módulo del servidor de la API.
const reads = (src) => /from\s+["']@\/lib\/api-server["']/.test(src);

test("toda página del gerente que lee datos es force-dynamic", () => {
  const all = pages(MANAGER);
  const withData = all.filter((file) => reads(readFileSync(file, "utf8")));
  assert.ok(withData.length >= 5, `se esperaban al menos 5 páginas con datos, hay ${withData.length}`);
  const missing = withData
    .filter((file) => !/export\s+const\s+dynamic\s*=\s*["']force-dynamic["']/.test(readFileSync(file, "utf8")))
    .map((file) => relative(WEB, file));
  assert.deepEqual(missing, []);
});

test("api-server.ts no cachea: cada llamada generada recibe las opciones de requestInit", () => {
  const src = readFileSync(join(WEB, "src/lib/api-server.ts"), "utf8");
  // Llamadas a funciones generadas (nombres ...ApiV1...), sin contar el bloque de imports.
  const body = src.slice(src.indexOf("export const CHILD_LIMIT"));
  const calls = [...body.matchAll(/\b(\w+ApiV1\w+)\(([^;]*?)\);/gs)];
  assert.ok(calls.length >= 5, `llamadas generadas encontradas: ${calls.length}`);
  for (const [, name, args] of calls) {
    assert.match(args.trim(), /\binit\s*,?\s*$/, `${name} debe recibir init`);
  }
  // init sale de authedInit, que arma las opciones con requestInit (cache no-store).
  assert.match(src, /requestInit\(SESSION_COOKIE,/);
  assert.equal((src.match(/await authedInit\(\)/g) ?? []).length, calls.length);
  assert.equal(/force-cache|revalidate|next:\s*\{/.test(src), false);
});

test("requestInit fija cache no-store", async () => {
  const { requestInit } = await import("../src/lib/api-request.ts");
  assert.equal(requestInit("c", "t").cache, "no-store");
});
