import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

// Contraste AA de los pares del menú de usuario en los dos temas, con los hex de tokens.css.
const css = readFileSync(path.resolve(import.meta.dirname, "../../../../packages/tokens/tokens.css"), "utf8");
const darkFrom = css.indexOf("prefers-color-scheme: dark");
const token = (name: string, from: number): string => {
  const m = new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`).exec(css.slice(from));
  if (!m) throw new Error(name);
  return m[1]!;
};
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

describe.each([
  ["claro", 0],
  ["oscuro", darkFrom],
])("menú de usuario: contraste en tema %s", (_theme, from) => {
  // Fondo del menú y fondo de la fila con hover o con el submenú abierto.
  test.each(["surface-raised", "surface"])("texto sobre %s ≥ 4,5:1", (background) => {
    for (const ink of ["ink", "ink-muted", "estado-alerta"]) {
      expect(ratio(token(ink, from), token(background, from)), ink).toBeGreaterThanOrEqual(4.5);
    }
  });

  // ✓ y foco no son texto: 3:1.
  test.each(["surface-raised", "surface"])("✓ y foco sobre %s ≥ 3:1", (background) => {
    for (const mark of ["link", "focus-ring"]) {
      expect(ratio(token(mark, from), token(background, from)), mark).toBeGreaterThanOrEqual(3);
    }
  });
});
