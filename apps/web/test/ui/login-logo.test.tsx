import { screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { catalogs, renderIntl } from "./helpers/intl";

// A4: el login muestra el logo horizontal oficial (A en claro, B en oscuro) encima de la tarjeta,
// sobre el fondo de la página. Textos alternativos y subtítulo salen de los catálogos es / en.
const state = vi.hoisted(() => ({ locale: "es" as "es" | "en" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/login",
}));
vi.mock("next-intl/server", async () => {
  const { catalogs: cats } = await import("./helpers/intl");
  return {
    getTranslations: async (namespace: string) => (key: string) =>
      `${namespace}.${key}`
        .split(".")
        .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], cats[state.locale]),
  };
});

// LoginPreferences es un componente de servidor asíncrono: se prueba en login-preferences.test.tsx.
vi.mock("@/components/LoginPreferences", () => ({
  LoginPreferences: () => <div data-testid="preferences" />,
}));
// Los selectores segmentados son los del menú de usuario: el login ya no debe usarlos.
vi.mock("@/components/LocaleSwitcher", () => ({ LocaleSwitcher: () => <div data-testid="locale" /> }));
vi.mock("@/components/ThemeSwitcher", () => ({ ThemeSwitcher: () => <div data-testid="theme" /> }));

import LoginPage from "@/app/login/page";

async function renderLogin(locale: "es" | "en") {
  state.locale = locale;
  return renderIntl(await LoginPage(), locale);
}

describe.each(["es", "en"] as const)("login: logo y textos (%s)", (locale) => {
  test("logo A y B con el texto alternativo «Aeris HVAC», 160 px y sin deformar", async () => {
    const { container } = await renderLogin(locale);
    const imgs = Array.from(container.querySelectorAll("img"));
    const a = imgs.find((i) => i.getAttribute("src")!.includes("Aeris_logo_A_horizontal"))!;
    const b = imgs.find((i) => i.getAttribute("src")!.includes("Aeris_logo_B_horizontal_oscuro"))!;
    expect(a).toBeTruthy();
    expect(b).toBeTruthy();
    for (const img of [a, b]) {
      expect(img.getAttribute("alt")).toBe("Aeris HVAC");
      expect(img.getAttribute("alt")).toBe(catalogs[locale].Login.logoLabel);
      expect(img.getAttribute("width")).toBe("160");
      expect(img.getAttribute("height")).toBe(String(Math.round((160 * 666) / 1697)));
    }
    expect(a.className).toContain("brand-logo-light");
    expect(b.className).toContain("brand-logo-dark");
  });

  test("área de seguridad = altura de «HVAC» (152/1697 del ancho ≈ 14 px a 160 px) alrededor del logo", async () => {
    const { container } = await renderLogin(locale);
    const wrapper = container.querySelector("img")!.parentElement!;
    expect(wrapper.style.padding).toBe(`${Math.round((160 * 152) / 1697)}px`);
  });

  test("el logo va encima de la tarjeta, fuera de ella", async () => {
    const { container } = await renderLogin(locale);
    const card = container.querySelector(".bg-surface-raised")!;
    expect(card.querySelector("img")).toBeNull();
    const logo = container.querySelector("img")!;
    expect(card.compareDocumentPosition(logo) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });

  test("las preferencias van debajo de la tarjeta, fuera de ella", async () => {
    const { container } = await renderLogin(locale);
    const card = container.querySelector(".bg-surface-raised")!;
    const preferences = screen.getByTestId("preferences");
    expect(card.contains(preferences)).toBe(false);
    expect(card.compareDocumentPosition(preferences) & Node.DOCUMENT_POSITION_FOLLOWING)
      .toBeTruthy();
    expect(container.querySelector("main")!.lastElementChild).toBe(preferences);
  });

  test("lo primero es el logo y no quedan los selectores de antes", async () => {
    const { container } = await renderLogin(locale);
    const first = container.querySelector("main")!.firstElementChild!;
    expect(first.querySelector("img")).toBeTruthy();
    expect(screen.queryByTestId("locale")).toBeNull();
    expect(screen.queryByTestId("theme")).toBeNull();
  });

  test("ya no queda el texto provisional «HVAC» y el título es el del catálogo", async () => {
    await renderLogin(locale);
    expect(screen.queryByText("HVAC")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(catalogs[locale].Login.title);
  });
});

test("subtítulo exacto en es y en", () => {
  expect(catalogs.es.Login.tagline).toBe("Entra para ver tus órdenes de trabajo.");
  expect(catalogs.en.Login.tagline).toBe("Sign in to see your work orders.");
});

test("en inglés el acceso se llama «Sign in» y no queda «Log in» en Login", () => {
  expect(catalogs.en.Login.title).toBe("Sign in");
  expect(catalogs.en.Login.submit).toBe("Sign in");
  expect(JSON.stringify(catalogs.en)).not.toMatch(/log in/i);
});
