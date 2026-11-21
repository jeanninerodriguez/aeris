import { readFileSync } from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { catalogs } from "./helpers/intl";

const state = vi.hoisted(() => ({ theme: undefined as string | undefined, locale: "es" as "es" | "en" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "aeris_theme"
        ? state.theme === undefined
          ? undefined
          : { value: state.theme }
        : undefined,
  }),
}));
vi.mock("next-intl/server", async () => {
  const cat = { es: (await import("../../messages/es.json")).default, en: (await import("../../messages/en.json")).default };
  return {
    getLocale: async () => state.locale,
    getTranslations: async (namespace: string) => (key: string) =>
      `${namespace}.${key}`
        .split(".")
        .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], cat[state.locale]),
  };
});
vi.mock("@/i18n/actions", () => ({ setTheme: async () => {}, setLocale: async () => {} }));

import { ThemeSwitcher } from "@/components/ThemeSwitcher";

beforeEach(() => {
  state.theme = undefined;
  state.locale = "es";
});

describe.each([["es"], ["en"]] as const)("ThemeSwitcher (%s)", (locale) => {
  const names = catalogs[locale].Header.theme;

  test("variante iconos: tres botones con nombre accesible y tooltip; sin cookie sigue al sistema", async () => {
    state.locale = locale;
    state.theme = undefined;
    render(await ThemeSwitcher({ variant: "icons" }));
    for (const [value, name] of [["system", names.system], ["light", names.light], ["dark", names.dark]] as const) {
      const button = screen.getByRole("button", { name }) as HTMLButtonElement;
      expect(button.value).toBe(value);
      expect(button.getAttribute("title")).toBe(name);
      expect(button.className).toContain("touch-target");
      expect(button.querySelector("svg[aria-hidden='true']")).toBeTruthy();
    }
    expect(screen.getByRole("button", { name: names.system }).getAttribute("aria-pressed")).toBe("true");
  });

  test("con un tema guardado, ese es el pulsado", async () => {
    state.locale = locale;
    state.theme = "dark";
    render(await ThemeSwitcher({ variant: "icons" }));
    expect(screen.getByRole("button", { name: names.dark }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: names.system }).getAttribute("aria-pressed")).toBe("false");
  });

  test("variante del menú: icono + texto en cada opción", async () => {
    state.locale = locale;
    render(await ThemeSwitcher({ variant: "menu" }));
    const light = screen.getByRole("button", { name: names.light });
    expect(light.textContent).toBe(names.light);
    expect(light.querySelector("svg[aria-hidden='true']")).toBeTruthy();
  });
});


test("el login incluye el selector de tema junto al de idioma y el layout raíz aplica la cookie", () => {
  const read = (file: string) => readFileSync(path.resolve(import.meta.dirname, "../../src", file), "utf8");
  const login = read("app/login/page.tsx");
  expect(login).toContain("<ThemeSwitcher");
  expect(login).toContain("<LocaleSwitcher");
  expect(read("app/layout.tsx")).toContain("getCurrentTheme");
});
