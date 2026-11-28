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

  test("tres botones solo icono, con aria-label y tooltip; sin cookie, «Sistema» está pulsada", async () => {
    state.locale = locale;
    render(await ThemeSwitcher());
    expect(screen.getAllByRole("button")).toHaveLength(3);
    for (const value of ["system", "light", "dark"] as const) {
      const button = screen.getByRole("button", { name: names[value] }) as HTMLButtonElement;
      expect(button.value).toBe(value);
      expect(button.textContent).toBe("");
      expect(button.getAttribute("aria-label")).toBe(names[value]);
      expect(button.getAttribute("title")).toBe(names[value]);
      expect(button.className).toContain("touch-target");
      expect(button.querySelector("svg[aria-hidden='true']")).toBeTruthy();
      expect(button.getAttribute("aria-pressed")).toBe(String(value === "system"));
    }
  });

  test("la etiqueta «Tema» va en la misma fila y el grupo lleva su nombre", async () => {
    state.locale = locale;
    render(await ThemeSwitcher());
    const group = screen.getByRole("group", { name: names.legend });
    expect(group.classList.contains("flex")).toBe(true);
    expect(group.querySelector("span[aria-hidden='true']")!.textContent).toBe(names.legend);
  });

  test("con un tema guardado, ese es el pulsado", async () => {
    state.locale = locale;
    state.theme = "dark";
    render(await ThemeSwitcher());
    expect(screen.getByRole("button", { name: names.dark }).getAttribute("aria-pressed"))
      .toBe("true");
    expect(screen.getByRole("button", { name: names.system }).getAttribute("aria-pressed"))
      .toBe("false");
  });
});

const read = (file: string) =>
  readFileSync(path.resolve(import.meta.dirname, "../../src", file), "utf8");

test("el login usa sus interruptores y el layout raíz aplica la cookie", () => {
  const login = read("app/login/page.tsx");
  expect(login).toContain("<LoginPreferences");
  expect(login).not.toMatch(/<(ThemeSwitcher|LocaleSwitcher)\b/);
  const preferences = read("components/LoginPreferences.tsx");
  expect(preferences).toContain("<ThemeSwitch ");
  expect(preferences).toContain("<LocaleSwitch ");
  expect(read("app/layout.tsx")).toContain("getCurrentTheme");
});

test("el menú de usuario usa el interruptor de idioma del login y el selector de tres temas", () => {
  const slot = read("components/UserMenuSlot.tsx");
  expect(slot).toContain("<LocaleSwitch />");
  expect(slot).toContain("<ThemeSwitcher />");
  for (const file of ["ThemeSwitcher", "SegmentedControl"]) {
    expect(read(`components/${file}.tsx`), file).not.toContain("hideLegend");
  }
  expect(read("components/ThemeSwitcher.tsx")).not.toMatch(/variant/);
});
