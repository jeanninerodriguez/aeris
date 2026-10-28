// El naranja es solo para el logo: no puede aparecer en ningún archivo de apps/ o packages/
// (salvo en este paquete: tokens.css, tokens.json, README.md y test/).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const pkg = resolve(here, "..");
const root = resolve(pkg, "..", "..");
const SKIP_DIRS = new Set(["node_modules", ".next", ".git"]);
const ALLOWED = [
  join(pkg, "tokens.css"),
  join(pkg, "tokens.json"),
  join(pkg, "README.md"),
  join(pkg, "test") + sep,
];
const PATTERN = /brand-naranja|#F97316/i;

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) yield* walk(full);
    else if (st.size < 2_000_000) yield full;
  }
}

test("brand-naranja y #F97316 no aparecen fuera de packages/tokens", () => {
  const offenders = [];
  for (const base of ["apps", "packages"]) {
    for (const file of walk(join(root, base))) {
      if (ALLOWED.some((a) => file === a || file.startsWith(a))) continue;
      const text = readFileSync(file);
      if (text.includes(0)) continue; // binario
      if (PATTERN.test(text.toString("utf8"))) offenders.push(relative(root, file));
    }
  }
  assert.deepEqual(offenders, [], `Naranja en: ${offenders.join(", ")}`);
});

test("brand-naranja no está en el bloque @theme (sin utilidad de Tailwind)", () => {
  const css = readFileSync(join(pkg, "tokens.css"), "utf8");
  const theme = css.slice(css.indexOf("@theme inline"));
  assert.ok(theme.length > 0);
  assert.ok(!/naranja|F97316/i.test(theme));
});
