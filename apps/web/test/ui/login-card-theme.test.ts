import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

// Tarjeta del login en oscuro: el logo B lleva incrustado un fondo carbon, así que la tarjeta pasa a
// carbon para que el logo se funda. En claro no cambia. Se resuelven las reglas reales de globals.css
// con jsdom (selectores + especificidad + orden); prefers-color-scheme se simula con `systemDark`.
const root = path.resolve(import.meta.dirname, "../..");
const read = (file: string) => readFileSync(path.resolve(root, file), "utf8");
const css = read("src/app/globals.css").replace(/\/\*[\s\S]*?\*\//g, "");
const tokens = JSON.parse(read("../../packages/tokens/tokens.json")) as {
  brand: Record<string, string>;
  themes: { dark: Record<string, string> };
};

type Rule = { selector: string; body: string; media: boolean; order: number };
const rules: Rule[] = [];
const walk = (text: string, media: boolean) => {
  const re = /(@media[^{]*)\{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}|([^{}]+)\{([^{}]*)\}/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m[1]) {
      if (m[1].includes("prefers-color-scheme: dark")) walk(m[2]!, true);
      continue;
    }
    if (!m[3]!.includes(".login-card")) continue;
    for (const selector of m[3]!.split(",")) {
      rules.push({ selector: selector.trim(), body: m[4]!, media, order: rules.length });
    }
  }
};
walk(css, false);

const specificity = (selector: string) => (selector.match(/\.[\w-]+|\[[^\]]+\]|:root/g) ?? []).length;

function cardBackground(systemDark: boolean, theme: "system" | "light" | "dark") {
  document.documentElement.removeAttribute("data-theme");
  if (theme !== "system") document.documentElement.setAttribute("data-theme", theme);
  document.body.innerHTML = '<div class="login-card"></div>';
  const card = document.body.firstElementChild!;
  const matching = rules
    .filter((r) => (!r.media || systemDark) && card.matches(r.selector))
    .sort((a, b) => specificity(a.selector) - specificity(b.selector) || a.order - b.order);
  let value: string | undefined;
  for (const rule of matching) {
    value = /(?:^|;)\s*background-color:\s*([^;]+)/.exec(rule.body)?.[1]?.trim() ?? value;
  }
  document.documentElement.removeAttribute("data-theme");
  return value;
}

describe("tarjeta del login según el tema", () => {
  // undefined = sin regla propia: manda la utilidad bg-surface-raised de la tarjeta.
  test.each([
    { systemDark: false, theme: "system", expected: undefined },
    { systemDark: true, theme: "system", expected: "var(--carbon)" },
    { systemDark: false, theme: "light", expected: undefined },
    { systemDark: true, theme: "light", expected: undefined },
    { systemDark: false, theme: "dark", expected: "var(--carbon)" },
    { systemDark: true, theme: "dark", expected: "var(--carbon)" },
  ] as const)("sistema oscuro=$systemDark, tema=$theme → $expected", ({ systemDark, theme, expected }) => {
    expect(cardBackground(systemDark, theme)).toBe(expected);
  });

  test("las reglas van fuera de @layer: ganan a la utilidad bg-surface-raised", () => {
    for (const block of css.matchAll(/@layer[^{]*\{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}/g)) {
      expect(block[1]).not.toContain(".login-card");
    }
  });

  test("el fondo incrustado del logo B es exactamente el token carbon", () => {
    const svg = read("../../packages/tokens/assets/Aeris_logo_B_horizontal_oscuro.svg");
    expect(/<rect id="fondo"[^>]*fill="(#[0-9A-F]{6})"/i.exec(svg)![1]).toBe(tokens.brand.carbon);
  });
});

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

describe("contraste sobre la tarjeta carbon (tema oscuro)", () => {
  const dark = tokens.themes.dark;
  const carbon = tokens.brand.carbon!;

  test("la tarjeta queda un paso más clara que el fondo de la página", () => {
    expect(luminance(carbon)).toBeGreaterThan(luminance(dark.surface!));
  });

  test.each(["ink", "ink-muted"])("texto %s ≥ 4,5:1", (name) => {
    expect(ratio(dark[name]!, carbon)).toBeGreaterThanOrEqual(4.5);
  });

  // Bordes de los campos, pista de los interruptores (apagada: borde; encendida: action) y foco.
  test.each(["border-control", "action", "focus-ring"])("%s ≥ 3:1", (name) => {
    expect(ratio(dark[name]!, carbon)).toBeGreaterThanOrEqual(3);
  });

  test("lo escrito en los campos y el pulgar del interruptor apagado, sobre surface-raised", () => {
    expect(ratio(dark.ink!, dark["surface-raised"]!)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(dark["border-control"]!, dark["surface-raised"]!)).toBeGreaterThanOrEqual(3);
  });
});
