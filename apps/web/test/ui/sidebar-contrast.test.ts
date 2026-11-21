import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

// A2: contraste WCAG 2.2 AA de los pares del menú lateral, calculado con los hex de tokens.css
// (el menú es carbon en los dos temas). Texto ≥ 4,5:1; no texto (foco, borde de control) ≥ 3:1.
const css = readFileSync(path.resolve(import.meta.dirname, "../../../../packages/tokens/tokens.css"), "utf8");
const token = (name: string, from = 0): string => {
  const m = new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`).exec(css.slice(from));
  if (!m) throw new Error(name);
  return m[1]!;
};
const darkFrom = css.indexOf("prefers-color-scheme: dark");

const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
const luminance = (hex: string) => {
  const [r, g, b] = [0, 1, 2].map((i) => {
    const c = channel(hex, i) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};
// Mezcla de `fg` con opacidad `alpha` sobre `bg` (equivale a text-hielo/80 o bg-hielo/10).
const over = (fg: string, bg: string, alpha: number) =>
  "#" +
  [0, 1, 2]
    .map((i) => Math.round(alpha * channel(fg, i) + (1 - alpha) * channel(bg, i)).toString(16).padStart(2, "0"))
    .join("");

const carbon = token("carbon");
const hielo = token("hielo");
const cianClaro = token("cian-claro");

describe("menú lateral: contraste", () => {
  test("texto hielo y empresa hielo/80 sobre carbon", () => {
    expect(ratio(hielo, carbon)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(over(hielo, carbon, 0.8), carbon)).toBeGreaterThanOrEqual(4.5);
  });

  test("hover hielo/10: texto hielo y hielo/80", () => {
    const hover = over(hielo, carbon, 0.1);
    expect(ratio(hielo, hover)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(over(hielo, carbon, 0.8), hover)).toBeGreaterThanOrEqual(4.5);
  });

  test("activo: carbon sobre cian-claro", () => {
    expect(ratio(carbon, cianClaro)).toBeGreaterThanOrEqual(4.5);
  });

  test("contador estado-aviso en el tema claro y en el oscuro", () => {
    expect(ratio(token("estado-aviso"), token("estado-aviso-fondo"))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(token("estado-aviso", darkFrom), token("estado-aviso-fondo", darkFrom))).toBeGreaterThanOrEqual(4.5);
  });

  test("foco cian-claro sobre carbon ≥ 3:1; el --focus-ring del tema claro NO llega (por eso el menú lo sustituye)", () => {
    expect(ratio(cianClaro, carbon)).toBeGreaterThanOrEqual(3);
    expect(ratio(token("focus-ring"), carbon)).toBeLessThan(3);
  });
});
