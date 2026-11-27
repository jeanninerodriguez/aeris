import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { renderIntl } from "./helpers/intl";

// Fondo decorativo de píxeles de la pantalla de acceso. jsdom no hace layout: aquí se comprueba la
// estructura, el dibujo, los colores y las clases; que no haya solapes solo se ve en el navegador.
const state = vi.hoisted(() => ({ locale: "es" as "es" | "en" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));
vi.mock("next-intl/server", async () => {
  const { catalogs } = await import("./helpers/intl");
  return {
    getTranslations: async (namespace: string) => (key: string) =>
      `${namespace}.${key}`
        .split(".")
        .reduce<unknown>(
          (node, part) => (node as Record<string, unknown> | undefined)?.[part],
          catalogs[state.locale],
        ),
  };
});
vi.mock("@/components/LoginPreferences", () => ({
  LoginPreferences: () => <div data-testid="preferences" />,
}));

import LoginPage from "@/app/login/page";

const SRC = path.resolve(import.meta.dirname, "../../src");

async function renderLogin(locale: "es" | "en" = "es") {
  state.locale = locale;
  return renderIntl(await LoginPage(), locale);
}

function onlyBackdrop(): HTMLElement {
  const all = screen.queryAllByTestId("login-backdrop");
  expect(all).toHaveLength(1);
  return all[0]!;
}

const rectsOf = (zone: Element) => Array.from(zone.querySelectorAll("rect"));
const toneOf = (rect: Element) => rect.getAttribute("class") ?? "";

const LOCALES = ["es", "en"] as const;

describe.each(LOCALES)("login: fondo de píxeles (%s)", (locale) => {
  test("hay un solo patrón, decorativo, sin texto ni nada enfocable", async () => {
    await renderLogin(locale);
    const zone = onlyBackdrop();
    expect(zone.getAttribute("aria-hidden")).toBe("true");
    expect(zone.querySelectorAll("svg")).toHaveLength(1);
    const svg = zone.querySelector("svg")!;
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("focusable")).toBe("false");
    expect(zone.textContent).toBe("");
    expect(zone.querySelector("title, desc, text, a, button, input, [tabindex]")).toBeNull();
  });

  test("va fuera de <main>, del cuadro y de las preferencias, y después de <main>", async () => {
    const { container } = await renderLogin(locale);
    const zone = onlyBackdrop();
    const main = container.querySelector("main")!;
    expect(main.contains(zone)).toBe(false);
    expect(container.querySelector(".bg-surface-raised")!.contains(zone)).toBe(false);
    expect(screen.getByTestId("preferences").contains(zone)).toBe(false);
    expect(main.nextElementSibling).toBe(zone);
  });
});

test("solo el login usa el patrón: ni el layout raíz ni otras rutas lo importan", () => {
  const users = readdirSync(SRC, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file))
    .filter((file) => readFileSync(path.join(SRC, file), "utf8").includes("LoginBackdrop"))
    .sort();
  expect(users).toEqual(["app/login/page.tsx", "components/LoginBackdrop.tsx"]);
});

describe("dibujo", () => {
  const cells = (zone: Element) =>
    rectsOf(zone).map((rect) => ({
      column: Number(rect.getAttribute("x")) / 20,
      row: Number(rect.getAttribute("y")) / 20,
    }));

  test("78 cuadrados de 17 en rejilla de 16 × 16 con paso 20, sin celdas repetidas", async () => {
    await renderLogin();
    const zone = onlyBackdrop();
    expect(zone.querySelector("svg")!.getAttribute("viewBox")).toBe("0 0 317 317");
    expect(rectsOf(zone)).toHaveLength(78);
    for (const rect of rectsOf(zone)) {
      expect(rect.getAttribute("width")).toBe("17");
      expect(rect.getAttribute("height")).toBe("17");
    }
    for (const { column, row } of cells(zone)) {
      for (const value of [column, row]) {
        expect(Number.isInteger(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThan(16);
      }
    }
    expect(new Set(cells(zone).map((c) => `${c.column},${c.row}`)).size).toBe(78);
  });

  test("denso abajo y a la derecha, disperso arriba, con la esquina rellena", async () => {
    await renderLogin();
    const all = cells(onlyBackdrop());
    const count = (match: (c: (typeof all)[number]) => boolean) => all.filter(match).length;
    expect(count((c) => c.row >= 8)).toBeGreaterThan(3 * count((c) => c.row < 8));
    expect(count((c) => c.column >= 8)).toBeGreaterThan(3 * count((c) => c.column < 8));
    expect(all).toContainEqual({ column: 15, row: 15 });
  });

  test("solo usa brand-cian, cian-claro, ink-muted y line, en la proporción prevista", async () => {
    await renderLogin();
    const tones: Record<string, number> = {};
    for (const rect of rectsOf(onlyBackdrop())) {
      tones[toneOf(rect)] = (tones[toneOf(rect)] ?? 0) + 1;
    }
    expect(tones).toEqual({
      "fill-brand-cian": 27,
      "fill-cian-claro": 20,
      "fill-ink-muted": 6,
      "fill-line": 25,
    });
  });

  test("sin link, action, hielo, naranja, colores literales, estilos ni degradados", async () => {
    await renderLogin();
    const zone = onlyBackdrop();
    expect(zone.outerHTML).not.toMatch(/fill-(link|action|hielo|carbon|ink(?!-muted))\b/);
    expect(zone.outerHTML).not.toMatch(/naranja|#[0-9a-f]{3,8}\b|rgb\(|hsl\(|gradient|url\(/i);
    expect(zone.querySelector("style, [style], [fill], defs")).toBeNull();
  });

  test("atenúan por tema los azules y los grises; los pálidos (line) no", async () => {
    await renderLogin();
    for (const rect of rectsOf(onlyBackdrop())) {
      const accent = rect.closest(".login-backdrop-accent") !== null;
      const neutral = rect.closest(".login-backdrop-neutral") !== null;
      const tone = toneOf(rect);
      expect(accent).toBe(tone === "fill-brand-cian" || tone === "fill-cian-claro");
      expect(neutral).toBe(tone === "fill-ink-muted");
    }
  });

  test("es determinista: dos pintados son idénticos", async () => {
    const first = await renderLogin();
    const before = onlyBackdrop().outerHTML;
    first.unmount();
    await renderLogin();
    expect(onlyBackdrop().outerHTML).toBe(before);
  });
});

// Contrato de clases: comprueba la intención del CSS, no el layout resultante.
describe("clases de colocación", () => {
  const has = (element: Element, classes: string) => {
    for (const name of classes.split(" ")) {
      expect(element.classList.contains(name), name).toBe(true);
    }
  };

  test("el contenedor de la pantalla ocupa al menos el alto visible, en columna", async () => {
    const { container } = await renderLogin();
    has(container.querySelector("main")!.parentElement!, "relative flex min-h-dvh flex-col");
  });

  test("menos de 1024 px: solo el alto sobrante, recortado, sin alto propio ni clics", async () => {
    await renderLogin();
    const zone = onlyBackdrop();
    has(zone, "pointer-events-none relative min-h-0 flex-1 overflow-hidden");
    expect(zone.getAttribute("class")).not.toMatch(/(^|\s)(md:)?min-h-(?!0(\s|$))/);
    has(zone.querySelector("svg")!, "absolute right-0 bottom-0 size-50 md:size-65");
  });

  test("desde 1024 px: abajo a la derecha, sin llegar a la columna central de 25 rem", async () => {
    await renderLogin();
    const zone = onlyBackdrop();
    has(zone, "lg:absolute lg:right-0 lg:bottom-0 lg:aspect-square");
    has(zone, "lg:w-[min(25rem,calc(50%-14rem))]");
    has(zone.querySelector("svg")!, "lg:size-full");
  });
});

describe("opacidad según el tema (globals.css)", () => {
  const source = readFileSync(path.join(SRC, "app/globals.css"), "utf8");
  const css = source.replace(/\/\*[\s\S]*?\*\//g, "");

  type Rule = { selector: string; body: string; media: boolean; order: number };
  const rules: Rule[] = [];
  const walk = (text: string, media: boolean) => {
    const re = /(@media[^{]*)\{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}|([^{}]+)\{([^{}]*)\}/g;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      if (m[1]) {
        if (m[1].includes("prefers-color-scheme: dark")) walk(m[2]!, true);
        continue;
      }
      if (!m[3]!.includes(".login-backdrop")) continue;
      for (const selector of m[3]!.split(",")) {
        rules.push({ selector: selector.trim(), body: m[4]!, media, order: rules.length });
      }
    }
  };
  walk(css, false);

  const specificity = (selector: string) =>
    (selector.match(/\.[\w-]+|\[[^\]]+\]|:root/g) ?? []).length;

  // Valor de una propiedad en el elemento: gana la regla más específica y, a igualdad, la última.
  function resolve(element: Element, property: string, systemDark: boolean) {
    const matching = rules
      .filter((r) => (!r.media || systemDark) && element.matches(r.selector))
      .sort((a, b) => specificity(a.selector) - specificity(b.selector) || a.order - b.order);
    let value: string | undefined;
    for (const rule of matching) {
      const found = new RegExp(`(?:^|;)\\s*${property}:\\s*([^;]+)`).exec(rule.body);
      if (found) value = found[1]!.trim();
    }
    return value;
  }

  const LIGHT = { accent: "1", neutral: "1" };
  const DARK = { accent: "0.35", neutral: "0.2" };

  test.each([
    { systemDark: false, theme: "system", expected: LIGHT },
    { systemDark: true, theme: "system", expected: DARK },
    { systemDark: false, theme: "light", expected: LIGHT },
    { systemDark: true, theme: "light", expected: LIGHT },
    { systemDark: false, theme: "dark", expected: DARK },
    { systemDark: true, theme: "dark", expected: DARK },
  ])("sistema oscuro=$systemDark, tema=$theme", ({ systemDark, theme, expected }) => {
    document.documentElement.removeAttribute("data-theme");
    if (theme !== "system") document.documentElement.setAttribute("data-theme", theme);
    document.body.innerHTML = '<div class="login-backdrop"></div>';
    const zone = document.body.firstElementChild!;
    expect({
      accent: resolve(zone, "--login-backdrop-accent", systemDark),
      neutral: resolve(zone, "--login-backdrop-neutral", systemDark),
    }).toEqual(expected);
    document.documentElement.removeAttribute("data-theme");
  });

  test.each(["accent", "neutral"])("el grupo %s aplica su variable", (group) => {
    document.body.innerHTML = `<g class="login-backdrop-${group}"></g>`;
    expect(resolve(document.body.firstElementChild!, "opacity", false)).toBe(
      `var(--login-backdrop-${group})`,
    );
  });
});
