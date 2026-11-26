// El naranja es solo para el logo: no puede aparecer en ningún archivo de apps/ o packages/
// (salvo en este paquete: tokens.css, tokens.json, README.md y test/).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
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
  // Logos oficiales: el manual de marca exige la flecha cálida en #F97316 y prohíbe cambiar sus
  // colores. Solo estos cuatro archivos, por ruta exacta (no la carpeta assets entera).
  join(pkg, "assets", "Aeris_logo_A_horizontal.svg"),
  join(pkg, "assets", "Aeris_logo_B_horizontal_oscuro.svg"),
  join(pkg, "assets", "Aeris_icono_C_claro.svg"),
  join(pkg, "assets", "Aeris_icono_D_oscuro.svg"),
  // Informe PDF de la API, por ruta exacta: copia exacta del logo A (la imagen de la API no incluye
  // packages/tokens; verificada por test_logo_asset_is_an_exact_copy_of_the_brand_logo_a) y la
  // constante de un test del informe que comprueba que el naranja solo lo lleva el logo.
  join(root, "apps", "api", "assets", "logo", "Aeris_logo_A_horizontal.svg"),
  join(root, "apps", "api", "tests", "report_helpers.py"),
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

// Una entrada que termina en separador es una carpeta; el resto son archivos de ruta exacta.
function isAllowed(file, allowed) {
  return allowed.some((a) => (a.endsWith(sep) ? file.startsWith(a) : file === a));
}

function findOffenders(base, allowed) {
  const offenders = [];
  for (const file of walk(base)) {
    if (isAllowed(file, allowed)) continue;
    const text = readFileSync(file);
    if (text.includes(0)) continue; // binario
    if (PATTERN.test(text.toString("utf8"))) offenders.push(file);
  }
  return offenders;
}

test("brand-naranja y #F97316 no aparecen fuera de lo permitido", () => {
  const offenders = ["apps", "packages"].flatMap((base) =>
    findOffenders(join(root, base), ALLOWED).map((file) => relative(root, file)),
  );
  assert.deepEqual(offenders, [], `Naranja en: ${offenders.join(", ")}`);
});

test("ALLOWED solo admite los cuatro SVG oficiales por ruta exacta, no la carpeta assets", () => {
  const assets = ALLOWED.filter((a) => a.startsWith(join(pkg, "assets")));
  assert.equal(assets.length, 4);
  for (const a of assets) assert.ok(a.endsWith(".svg") && !a.endsWith(sep), a);
});

test("el detector sigue fallando con #F97316 en cualquier otro archivo y no mira .next ni node_modules", () => {
  const tmp = mkdtempSync(join(tmpdir(), "naranja-"));
  try {
    const put = (rel, text) => {
      const full = join(tmp, rel);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, text);
      return full;
    };
    const official = put("assets/Aeris_icono_C_claro.svg", '<path fill="#F97316"/>');
    const sibling = put("assets/Otro_logo.svg", '<path fill="#f97316"/>'); // mismo directorio, no permitido
    const lookalike = put("assets/Aeris_icono_C_claro.svg.bak", "#F97316"); // prefijo de un permitido
    const css = put("src/estilos.css", "color: var(--brand-naranja);");
    const code = put("src/app.tsx", 'const c = "#F97316";');
    put(".next/static/media/logo.svg", "#F97316");
    put("node_modules/paquete/logo.svg", "#F97316");
    put("src/limpio.ts", "const c = '#0284C7';");

    const found = findOffenders(tmp, [official]).sort();
    assert.deepEqual(found, [sibling, lookalike, css, code].sort());
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("brand-naranja no está en el bloque @theme (sin utilidad de Tailwind)", () => {
  const css = readFileSync(join(pkg, "tokens.css"), "utf8");
  const theme = css.slice(css.indexOf("@theme inline"));
  assert.ok(theme.length > 0);
  assert.ok(!/naranja|F97316/i.test(theme));
});
