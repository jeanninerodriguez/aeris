import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

// Con «Sistema» y antes de hidratar, el login lleva los dos botones del interruptor de tema: el CSS
// debe dejar visible exactamente uno. Se leen las reglas reales de globals.css y se resuelven con
// jsdom (selectores + especificidad + orden); prefers-color-scheme se simula con `systemDark`.
const css = readFileSync(path.resolve(import.meta.dirname, "../../src/app/globals.css"), "utf8");

type Rule = { selector: string; display: string; media: boolean; order: number };

function parseRules(source: string): Rule[] {
  const rules: Rule[] = [];
  let order = 0;
  const walk = (text: string, media: boolean) => {
    const re = /(@media[^{]*)\{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}|([^{}]+)\{([^{}]*)\}/g;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      if (m[1]) {
        if (m[1].includes("prefers-color-scheme: dark")) walk(m[2]!, true);
        continue;
      }
      const display = /(?:^|;|\s)display:\s*([a-z-]+)/.exec(m[4]!)?.[1];
      if (!display || !/theme-if-/.test(m[3]!)) continue;
      for (const selector of m[3]!.split(",")) {
        rules.push({ selector: selector.trim(), display, media, order: order++ });
      }
    }
  };
  walk(source.replace(/\/\*[\s\S]*?\*\//g, ""), false);
  return rules;
}

const specificity = (selector: string) =>
  (selector.match(/\.[\w-]+|\[[^\]]+\]|:root/g) ?? []).length;
const rules = parseRules(css);

type Theme = "system" | "light" | "dark";

function visible(version: "light" | "dark", systemDark: boolean, theme: Theme) {
  document.documentElement.removeAttribute("data-theme");
  if (theme !== "system") document.documentElement.setAttribute("data-theme", theme);
  document.body.innerHTML = `<span class="theme-if-${version}"></span>`;
  const el = document.body.firstElementChild!;
  // Sin regla propia, un <span> se ve.
  let display = "inline";
  let best = [-1, -1];
  for (const r of rules) {
    if (r.media && !systemDark) continue;
    if (!el.matches(r.selector)) continue;
    const rank = [specificity(r.selector), r.order];
    if (rank[0]! > best[0]! || (rank[0] === best[0] && rank[1]! > best[1]!)) {
      best = rank;
      display = r.display;
    }
  }
  return display !== "none";
}

const cases = [
  { systemDark: false, theme: "system", shows: "light" },
  { systemDark: true, theme: "system", shows: "dark" },
  { systemDark: false, theme: "light", shows: "light" },
  { systemDark: true, theme: "light", shows: "light" },
  { systemDark: false, theme: "dark", shows: "dark" },
  { systemDark: true, theme: "dark", shows: "dark" },
] as const;

describe("interruptor de tema: variante visible según tema", () => {
  test.each(cases)(
    "sistema oscuro=$systemDark, tema=$theme → solo $shows",
    ({ systemDark, theme, shows }) => {
      const other = shows === "light" ? "dark" : "light";
      expect(visible(shows, systemDark, theme)).toBe(true);
      expect(visible(other, systemDark, theme)).toBe(false);
    },
  );
});
