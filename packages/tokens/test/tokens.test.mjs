// Coherencia entre tokens.json (fuente) y tokens.css, y reglas del Manual v1.3.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { compute, ratio } from "../scripts/contrast.mjs";

const read = (f) => readFileSync(fileURLToPath(new URL(`../${f}`, import.meta.url)), "utf8");
const json = JSON.parse(read("tokens.json"));
const css = read("tokens.css");

// Extrae las declaraciones `--x: valor;` del bloque que empieza en `selector {`.
function declarations(selector) {
  const start = css.indexOf(selector);
  assert.notEqual(start, -1, `No existe ${selector}`);
  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);
  const out = {};
  for (const m of css.slice(open, close).matchAll(/--([\w-]+):\s*([^;]+);/g)) out[m[1]] = m[2];
  return out;
}

test("marca: HEX del CSS = JSON = Manual v1.3", () => {
  const manual = {
    hielo: "#F8FAFC", carbon: "#1E293B", "brand-cian": "#0284C7", "azul-profundo": "#0369A1",
    "gris-pizarra": "#475569", "brand-naranja": "#F97316", "cian-claro": "#38BDF8",
    blanco: "#FFFFFF",
  };
  assert.deepEqual(json.brand, manual);
  const root = declarations(":root {");
  for (const [k, v] of Object.entries(manual)) assert.equal(root[k], v, k);
});

test("tema claro del CSS = JSON", () => {
  const root = declarations(":root {");
  for (const [k, v] of Object.entries(json.themes.light)) assert.equal(root[k], v, k);
});

test("tema oscuro del CSS (media y data-theme) = JSON", () => {
  const media = declarations(':root:not([data-theme="light"]) {');
  const forced = declarations(':root[data-theme="dark"] {');
  assert.deepEqual(Object.keys(json.themes.dark), Object.keys(json.themes.light));
  for (const [k, v] of Object.entries(json.themes.dark)) {
    assert.equal(media[k], v, `media ${k}`);
    assert.equal(forced[k], v, `forzado ${k}`);
  }
});

test("--sidebar-border: único en los dos temas, igual que el JSON (#334155 sobre carbon)", () => {
  const root = declarations(":root {");
  assert.equal(root["sidebar-border"], json.sidebar.border);
  assert.equal(json.sidebar.border, "#334155");
  for (const selector of [':root:not([data-theme="light"]) {', ':root[data-theme="dark"] {']) {
    assert.ok(!("sidebar-border" in declarations(selector)), selector);
  }
});

// Excepción aprobada por la fundadora (28/11/2026): fondo y línea propios del tema oscuro.
test("tema oscuro: surface más oscuro que carbon, surface-raised más claro que surface y line nuevo", () => {
  const { dark } = json.themes;
  // El contraste con el negro crece con la luminancia: sirve para ordenar dos colores.
  const lightness = (hex) => ratio(hex, "#000000");
  assert.equal(dark.surface, "#0F172A");
  assert.ok(lightness(dark.surface) < lightness(json.brand.carbon), "surface < carbon");
  assert.equal(dark["surface-raised"], "#273449");
  assert.ok(lightness(dark["surface-raised"]) > lightness(dark.surface), "surface-raised > surface");
  assert.equal(dark.line, "#475569");
  for (const selector of [':root:not([data-theme="light"]) {', ':root[data-theme="dark"] {']) {
    const block = declarations(selector);
    assert.equal(block.surface, "#0F172A", selector);
    assert.equal(block.line, "#475569", selector);
  }
});

test("el tema claro no cambia", () => {
  const { light } = json.themes;
  assert.deepEqual(
    [light.surface, light["surface-raised"], light.line],
    ["#F8FAFC", "#FFFFFF", "#E2E8F0"],
  );
});

test("el media query oscuro respeta data-theme=light", () => {
  assert.match(css, /@media \(prefers-color-scheme: dark\)\s*{\s*:root:not\(\[data-theme="light"\]\)/);
});

test("@theme mapea todos los tokens de interfaz", () => {
  const theme = css.slice(css.indexOf("@theme inline"));
  for (const k of Object.keys(json.themes.light)) {
    assert.ok(theme.includes(`--color-${k}: var(--${k});`), `falta ${k}`);
  }
});

test("--font-titulos y --font-texto no se definen en el CSS (las rellenan las apps)", () => {
  assert.ok(!/^\s*--font-(titulos|texto):/m.test(css));
});

test("sin degradados", () => {
  assert.ok(!/gradient/i.test(css));
});

test("contraste WCAG 2.2 AA en ambos temas", () => {
  const fails = compute().filter((r) => !r.ok);
  assert.deepEqual(
    fails.map((r) => `${r.theme} ${r.fg}/${r.bg} ${r.ratio.toFixed(2)}`),
    [],
  );
});
