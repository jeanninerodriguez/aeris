import { screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { catalogs, renderIntl } from "./helpers/intl";

// El login muestra el logo horizontal oficial (A en claro, B en oscuro) arriba, dentro de la
// tarjeta, y las preferencias al pie de esta. Textos alternativos y subtítulo salen de los catálogos es / en.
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
// El selector segmentado de tema es el del menú de usuario: el login no debe usarlo.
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

  test("la tarjeta lleva, en orden: logo, título y subtítulo, formulario, pie, línea e interruptores", async () => {
    const { container } = await renderLogin(locale);
    const card = container.querySelector(".login-card")!;
    expect(card.classList.contains("bg-surface-raised")).toBe(true);
    const parts = [
      card.querySelector("img")!,
      card.querySelector("h1")!,
      screen.getByText(catalogs[locale].Login.tagline),
      card.querySelector("form")!,
      screen.getByText(catalogs[locale].Login.footer),
      card.querySelector("hr")!,
      screen.getByTestId("preferences"),
    ];
    for (const [index, part] of parts.entries()) {
      expect(card.contains(part), `parte ${index}`).toBe(true);
      if (index > 0) {
        const after = parts[index - 1]!.compareDocumentPosition(part) & Node.DOCUMENT_POSITION_FOLLOWING;
        expect(after, `orden de la parte ${index}`).toBeTruthy();
      }
    }
    expect(card.querySelector("hr")!.classList.contains("border-line")).toBe(true);
    expect(card.lastElementChild).toBe(screen.getByTestId("preferences"));
  });

  test("lo primero de la tarjeta es el logo, y en <main> no hay nada más que la tarjeta", async () => {
    const { container } = await renderLogin(locale);
    const main = container.querySelector("main")!;
    expect(main.children).toHaveLength(1);
    const card = main.firstElementChild!;
    expect(card.classList.contains("login-card")).toBe(true);
    expect(card.firstElementChild!.querySelector("img")).toBeTruthy();
    expect(container.querySelectorAll("img")).toHaveLength(2);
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
