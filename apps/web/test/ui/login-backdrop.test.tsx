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

type Side = "left" | "right";

function zones(): Record<Side, HTMLElement> {
  const all = screen.queryAllByTestId("login-backdrop");
  expect(all.map((zone) => zone.dataset.side)).toEqual(["left", "right"]);
  return { left: all[0]!, right: all[1]! };
}

const rectsOf = (zone: Element) => Array.from(zone.querySelectorAll("rect"));
const toneOf = (rect: Element) => rect.getAttribute("class") ?? "";

const LOCALES = ["es", "en"] as const;

describe.each(LOCALES)("login: fondo de píxeles (%s)", (locale) => {
  test("dos franjas decorativas, sin texto ni nada enfocable", async () => {
    await renderLogin(locale);
    for (const zone of Object.values(zones())) {
      expect(zone.getAttribute("aria-hidden")).toBe("true");
      expect(zone.querySelectorAll("svg")).toHaveLength(1);
      const svg = zone.querySelector("svg")!;
      expect(svg.getAttribute("aria-hidden")).toBe("true");
      expect(svg.getAttribute("focusable")).toBe("false");
      expect(zone.textContent).toBe("");
      expect(zone.querySelector("title, desc, text, a, button, input, [tabindex]")).toBeNull();
    }
  });

  test("van fuera de <main> y de la tarjeta, después de <main>", async () => {
    const { container } = await renderLogin(locale);
    const { left, right } = zones();
    const main = container.querySelector("main")!;
    for (const zone of [left, right]) {
      expect(main.contains(zone)).toBe(false);
      expect(container.querySelector(".login-card")!.contains(zone)).toBe(false);
      expect(zone.parentElement).toBe(main.parentElement);
    }
    expect(main.nextElementSibling).toBe(left);
    expect(left.nextElementSibling).toBe(right);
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
  const COLUMNS = 8;
  const ROWS = 64;
  const cells = (zone: Element) =>
    rectsOf(zone).map((rect) => ({
      column: Number(rect.getAttribute("x")) / 20,
      row: Number(rect.getAttribute("y")) / 20,
      tone: toneOf(rect),
      opacity: rect.getAttribute("fill-opacity"),
    }));

  test("estrecho y alto: cuadrados de 17 en rejilla de 8 × 64 con paso 20, sin celdas repetidas", async () => {
    await renderLogin();
    for (const zone of Object.values(zones())) {
      expect(zone.querySelector("svg")!.getAttribute("viewBox")).toBe("0 0 157 1277");
      for (const rect of rectsOf(zone)) {
        expect(rect.getAttribute("width")).toBe("17");
        expect(rect.getAttribute("height")).toBe("17");
      }
      for (const { column, row } of cells(zone)) {
        expect(Number.isInteger(column) && column >= 0 && column < COLUMNS).toBe(true);
        expect(Number.isInteger(row) && row >= 0 && row < ROWS).toBe(true);
      }
      expect(new Set(cells(zone).map((c) => `${c.column},${c.row}`)).size).toBe(cells(zone).length);
    }
  });

  test("cada franja se ancla a su borde exterior y llena el alto: al recortar se pierde el lado interior", async () => {
    await renderLogin();
    const { left, right } = zones();
    expect(left.querySelector("svg")!.getAttribute("preserveAspectRatio")).toBe("xMinYMid slice");
    expect(right.querySelector("svg")!.getAttribute("preserveAspectRatio")).toBe("xMaxYMid slice");
  });

  test("derecha: densa en el borde exterior y dispersa hacia dentro", async () => {
    await renderLogin();
    const all = cells(zones().right);
    const perColumn = Array.from({ length: COLUMNS }, (_, i) => all.filter((c) => c.column === i).length);
    for (let i = 1; i < COLUMNS; i += 1) expect(perColumn[i], `columna ${i}`).toBeGreaterThanOrEqual(perColumn[i - 1]!);
    expect(perColumn[0]).toBeGreaterThan(0);
    expect(perColumn[COLUMNS - 1]).toBeGreaterThanOrEqual(5 * perColumn[0]!);
    const outer = perColumn.slice(4).reduce((a, b) => a + b, 0);
    const inner = perColumn.slice(0, 4).reduce((a, b) => a + b, 0);
    expect(outer).toBeGreaterThan(2 * inner);
  });

  test("homogéneo en vertical: cualquier tramo de 8 filas que quede a la vista tiene el borde denso", async () => {
    await renderLogin();
    const all = cells(zones().right);
    for (let from = 0; from <= ROWS - 8; from += 1) {
      const band = all.filter((c) => c.row >= from && c.row < from + 8);
      expect(band.length, `filas ${from}-${from + 7}`).toBeGreaterThanOrEqual(20);
      expect(band.filter((c) => c.column === COLUMNS - 1).length, `borde, filas ${from}`).toBeGreaterThanOrEqual(5);
    }
  });

  test("la izquierda es el reflejo exacto de la derecha", async () => {
    await renderLogin();
    const { left, right } = zones();
    const key = (c: ReturnType<typeof cells>[number], column: number) => `${column},${c.row},${c.tone},${c.opacity}`;
    expect(cells(left).map((c) => key(c, c.column)).sort()).toEqual(
      cells(right).map((c) => key(c, COLUMNS - 1 - c.column)).sort(),
    );
  });

  test("solo usa brand-cian, cian-claro, ink-muted y line; en el borde mandan los azules", async () => {
    await renderLogin();
    const all = cells(zones().right);
    expect([...new Set(all.map((c) => c.tone))].sort()).toEqual([
      "fill-brand-cian",
      "fill-cian-claro",
      "fill-ink-muted",
      "fill-line",
    ]);
    const edge = all.filter((c) => c.column === COLUMNS - 1);
    expect(edge.filter((c) => /cian/.test(c.tone)).length).toBeGreaterThan(edge.length / 2);
  });

  test("sin link, action, hielo, naranja, colores literales, estilos ni degradados", async () => {
    await renderLogin();
    for (const zone of Object.values(zones())) {
      expect(zone.outerHTML).not.toMatch(/fill-(link|action|hielo|carbon|ink(?!-muted))\b/);
      expect(zone.outerHTML).not.toMatch(/naranja|#[0-9a-f]{3,8}\b|rgb\(|hsl\(|gradient|url\(/i);
      expect(zone.querySelector("style, [style], [fill], defs")).toBeNull();
    }
  });

  test("cada familia (azules, grises y pálidos) va en su grupo para atenuarla por tema", async () => {
    await renderLogin();
    for (const rect of Object.values(zones()).flatMap(rectsOf)) {
      const tone = toneOf(rect);
      expect(rect.closest(".login-backdrop-accent") !== null).toBe(/cian/.test(tone));
      expect(rect.closest(".login-backdrop-neutral") !== null).toBe(tone === "fill-ink-muted");
      expect(rect.closest(".login-backdrop-pale") !== null).toBe(tone === "fill-line");
    }
  });

  test("es determinista: dos pintados son idénticos", async () => {
    const html = () => Object.values(zones()).map((zone) => zone.outerHTML).join("");
    const first = await renderLogin();
    const before = html();
    first.unmount();
    await renderLogin();
    expect(html()).toBe(before);
  });
});

// Contrato de clases: comprueba la intención del CSS, no el layout resultante.
describe("clases de colocación", () => {
  const has = (element: Element, classes: string) => {
    for (const name of classes.split(" ")) {
      expect(element.classList.contains(name), name).toBe(true);
    }
  };

  test("el contenedor de la pantalla ocupa al menos el alto visible, en columna y como referencia", async () => {
    const { container } = await renderLogin();
    has(container.querySelector("main")!.parentElement!, "relative flex min-h-dvh flex-col");
  });

  test("dos franjas absolutas a toda la altura, recortadas y sin clics", async () => {
    await renderLogin();
    const { left, right } = zones();
    for (const zone of [left, right]) {
      has(zone, "login-backdrop pointer-events-none absolute inset-y-0 overflow-hidden");
      // Absolutas y recortadas: no provocan scroll en ningún eje.
      has(zone.querySelector("svg")!, "absolute inset-0 size-full");
    }
    has(left, "left-[env(safe-area-inset-left)]");
    has(right, "right-[env(safe-area-inset-right)]");
  });

  // Se calcula el ancho a partir de la propia clase w-[…] para varios anchos de pantalla y áreas
  // seguras, y se compara con el borde real de la tarjeta (25 rem centrada en <main>).
  function stripWidth(zone: Element, viewport: number, safeLeft: number, safeRight: number): number {
    const value = /(?:^|\s)w-\[(\S+)\](?:\s|$)/.exec(zone.getAttribute("class")!)![1]!;
    const expression = value
      .replaceAll("env(safe-area-inset-left)", `${safeLeft}`)
      .replaceAll("env(safe-area-inset-right)", `${safeRight}`)
      .replace(/([\d.]+)rem/g, (_, rem: string) => `${Number(rem) * 16}`)
      .replace(/([\d.]+)px/g, "$1")
      .replaceAll("50%", `${viewport / 2}`)
      .replaceAll("calc(", "(")
      .replaceAll("min(", "Math.min(")
      .replaceAll("max(", "Math.max(")
      .replaceAll("-", " - ");
    return new Function(`return ${expression};`)() as number;
  }

  const SAFE_AREAS = [[0, 0], [47, 47], [59, 0], [0, 59]] as const;
  const GAP = 24;

  test.each(SAFE_AREAS)("nunca pisan la tarjeta ni dan anchos negativos (safe-area %i / %i)", async (sl, sr) => {
    await renderLogin();
    const { left, right } = zones();
    for (let viewport = 320; viewport <= 3840; viewport += 1) {
      const padLeft = Math.max(16, sl);
      const padRight = Math.max(16, sr);
      const content = viewport - padLeft - padRight;
      const card = Math.min(400, content);
      const cardLeft = padLeft + (content - card) / 2;
      const cardRight = cardLeft + card;
      for (const [zone, edge, room] of [
        [left, sl, cardLeft],
        [right, sr, viewport - cardRight],
      ] as const) {
        const width = stripWidth(zone, viewport, sl, sr);
        expect(width).toBeGreaterThanOrEqual(0);
        expect(width).toBeLessThanOrEqual(160);
        if (width > 0) expect(edge + width + GAP, `a ${viewport} px`).toBeLessThanOrEqual(room);
      }
    }
  });

  test("a 360 px no se ven; aparecen al ensanchar hasta un tope de 10 rem", async () => {
    await renderLogin();
    for (const zone of Object.values(zones())) {
      expect(stripWidth(zone, 360, 0, 0)).toBe(0);
      expect(stripWidth(zone, 448, 0, 0)).toBe(0);
      expect(stripWidth(zone, 600, 0, 0)).toBe(76);
      expect(stripWidth(zone, 768, 0, 0)).toBe(160);
      expect(stripWidth(zone, 1920, 0, 0)).toBe(160);
    }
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

  const LIGHT = { accent: "1", neutral: "1", pale: "1" };
  // En oscuro, line (#475569) resalta sobre surface (#0F172A): los pálidos también se atenúan.
  const DARK = { accent: "0.35", neutral: "0.2", pale: "0.45" };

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
      pale: resolve(zone, "--login-backdrop-pale", systemDark),
    }).toEqual(expected);
    document.documentElement.removeAttribute("data-theme");
  });

  test.each(["accent", "neutral", "pale"])("el grupo %s aplica su variable", (group) => {
    document.body.innerHTML = `<g class="login-backdrop-${group}"></g>`;
    expect(resolve(document.body.firstElementChild!, "opacity", false)).toBe(
      `var(--login-backdrop-${group})`,
    );
  });
});
