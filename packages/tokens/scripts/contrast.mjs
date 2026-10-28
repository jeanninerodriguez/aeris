// Tabla de contraste WCAG 2.2 AA de los tokens. Sin dependencias.
// Uso: node scripts/contrast.mjs [--md]   (sale con código 1 si algún par falla)
import { readFileSync } from "node:fs";

const tokens = JSON.parse(readFileSync(new URL("../tokens.json", import.meta.url), "utf8"));

function luminance(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function ratio(a, b) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

// [primer plano, fondo, mínimo, descripción]
export const PAIRS = [
  ["ink", "surface", 4.5, "Texto corrido"],
  ["ink", "surface-raised", 4.5, "Texto en tarjeta"],
  ["ink-muted", "surface", 4.5, "Texto secundario"],
  ["ink-muted", "surface-raised", 4.5, "Texto secundario en tarjeta"],
  ["link", "surface", 4.5, "Enlace"],
  ["link", "surface-raised", 4.5, "Enlace en tarjeta"],
  ["on-action", "action", 4.5, "Texto de botón principal"],
  ["estado-ok", "estado-ok-fondo", 4.5, "Etiqueta OK"],
  ["estado-aviso", "estado-aviso-fondo", 4.5, "Etiqueta aviso"],
  ["estado-alerta", "estado-alerta-fondo", 4.5, "Etiqueta alerta"],
  ["estado-info", "estado-info-fondo", 4.5, "Etiqueta info"],
  ["estado-neutro", "estado-neutro-fondo", 4.5, "Etiqueta neutro"],
  ["focus-ring", "surface", 3, "Anillo de foco (no texto)"],
  ["focus-ring", "surface-raised", 3, "Anillo de foco en tarjeta (no texto)"],
  ["border-control", "surface", 3, "Borde de control (no texto)"],
  ["border-control", "surface-raised", 3, "Borde de control en tarjeta (no texto)"],
];

export function compute() {
  const rows = [];
  for (const theme of ["light", "dark"]) {
    const t = tokens.themes[theme];
    for (const [fg, bg, min, desc] of PAIRS) {
      const r = ratio(t[fg], t[bg]);
      rows.push({ theme, fg, bg, fgHex: t[fg], bgHex: t[bg], min, desc, ratio: r, ok: r >= min });
    }
  }
  return rows;
}

const fmt = (n) => (Math.floor(n * 100) / 100).toFixed(2).replace(".", ",");

if (import.meta.url === `file://${process.argv[1]}`) {
  const md = process.argv.includes("--md");
  const rows = compute();
  const header = "| Tema | Par | Uso | Colores | Mínimo | Ratio | AA |";
  const lines = [header, "| --- | --- | --- | --- | --- | --- | --- |"];
  for (const r of rows) {
    lines.push(
      `| ${r.theme === "light" ? "Claro" : "Oscuro"} | \`${r.fg}\` / \`${r.bg}\` | ${r.desc} ` +
        `| ${r.fgHex} sobre ${r.bgHex} | ${fmt(r.min)}:1 | ${fmt(r.ratio)}:1 | ` +
        `${r.ok ? "Cumple" : "FALLA"} |`,
    );
  }
  console.log(md ? lines.join("\n") : lines.join("\n").replaceAll("`", ""));
  const fails = rows.filter((r) => !r.ok);
  console.log(`\n${rows.length} pares, ${fails.length} fallan.`);
  process.exit(fails.length ? 1 : 0);
}
