import { readFileSync } from "node:fs";
import path from "node:path";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { catalogs, renderIntl } from "./helpers/intl";

// Preferencias de la pantalla de acceso: dos interruptores (tema e idioma) que reutilizan las
// acciones de servidor setTheme y setLocale.
const state = vi.hoisted(() => ({
  theme: undefined as string | undefined,
  locale: "es" as "es" | "en",
  cookiesSet: [] as [string, string][],
  revalidated: [] as unknown[][],
}));
const actions = vi.hoisted(() => ({
  setTheme: vi.fn(async (formData: FormData) => void formData),
  setLocale: vi.fn(async (formData: FormData) => void formData),
  applyUserLocale: vi.fn(async (value: string) => void value),
}));

vi.mock("@/i18n/actions", () => actions);
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "aeris_theme" && state.theme !== undefined ? { value: state.theme } : undefined,
    set: (name: string, value: string) => void state.cookiesSet.push([name, value]),
  }),
}));
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => void state.revalidated.push(args),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));
vi.mock("next-intl/server", async () => {
  const { catalogs: cats } = await import("./helpers/intl");
  return {
    getLocale: async () => state.locale,
    getTranslations: async (namespace: string) => (key: string) =>
      `${namespace}.${key}`
        .split(".")
        .reduce<unknown>(
          (node, part) => (node as Record<string, unknown> | undefined)?.[part],
          cats[state.locale],
        ),
  };
});

import { LocaleSwitch } from "@/components/LocaleSwitch";
import { LoginForm } from "@/components/LoginForm";
import { LoginPreferences } from "@/components/LoginPreferences";
import { ThemeSwitch } from "@/components/ThemeSwitch";

// jsdom no trae matchMedia: se simula el tema del sistema, con su evento de cambio.
const system = { dark: false, listeners: new Set<() => void>() };
const matchMedia = vi.fn((query: string) => ({
  media: query,
  get matches() {
    return query === "(prefers-color-scheme: dark)" && system.dark;
  },
  addEventListener: (_: string, listener: () => void) => void system.listeners.add(listener),
  removeEventListener: (_: string, listener: () => void) => void system.listeners.delete(listener),
}));

beforeEach(() => {
  state.theme = undefined;
  state.locale = "es";
  state.cookiesSet = [];
  state.revalidated = [];
  system.dark = false;
  system.listeners.clear();
  matchMedia.mockClear();
  actions.setTheme.mockClear();
  actions.setLocale.mockClear();
  vi.stubGlobal("matchMedia", matchMedia);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const LABEL = "Tema oscuro";
const switches = () => screen.getAllByRole("switch") as HTMLButtonElement[];
const only = () => {
  expect(switches()).toHaveLength(1);
  return switches()[0]!;
};

async function sent(action: typeof actions.setTheme, field: string) {
  await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
  return action.mock.calls[0]![0].get(field);
}

describe("interruptor de tema", () => {
  test.each([
    ["light", "false", "dark"],
    ["dark", "true", "light"],
  ] as const)("con %s guardado: aria-checked=%s y envía %s", async (theme, checked, next) => {
    render(<ThemeSwitch theme={theme} label={LABEL} />);
    expect(only().getAttribute("aria-checked")).toBe(checked);
    await userEvent.click(only());
    expect(await sent(actions.setTheme, "theme")).toBe(next);
    expect(actions.setLocale).not.toHaveBeenCalled();
  });

  test("una preferencia guardada manda sobre el tema del sistema", () => {
    system.dark = true;
    render(<ThemeSwitch theme="light" label={LABEL} />);
    expect(only().getAttribute("aria-checked")).toBe("false");
  });

  test.each([
    [true, "true", "light"],
    [false, "false", "dark"],
  ] as const)("Sistema (oscuro=%s), ya montado: un solo interruptor", async (dark, on, next) => {
    system.dark = dark;
    render(<ThemeSwitch theme="system" label={LABEL} />);
    expect(only().getAttribute("aria-checked")).toBe(on);
    await userEvent.click(only());
    expect(await sent(actions.setTheme, "theme")).toBe(next);
  });

  test("con Sistema, sigue los cambios del tema del sistema", () => {
    render(<ThemeSwitch theme="system" label={LABEL} />);
    expect(only().getAttribute("aria-checked")).toBe("false");
    act(() => {
      system.dark = true;
      system.listeners.forEach((listener) => listener());
    });
    expect(only().getAttribute("aria-checked")).toBe("true");
  });

  test("en el servidor con Sistema: dos botones, uno por tema, que elige el CSS", () => {
    const host = document.createElement("div");
    host.innerHTML = renderToString(<ThemeSwitch theme="system" label={LABEL} />);
    expect(host.querySelectorAll("[role='switch']")).toHaveLength(2);
    const light = host.querySelector(".theme-if-light [role='switch']")!;
    const dark = host.querySelector(".theme-if-dark [role='switch']")!;
    expect([light.getAttribute("aria-checked"), light.getAttribute("value")]).toEqual([
      "false",
      "dark",
    ]);
    expect([dark.getAttribute("aria-checked"), dark.getAttribute("value")]).toEqual([
      "true",
      "light",
    ]);
    for (const button of [light, dark]) expect(button.getAttribute("name")).toBe("theme");
    expect(matchMedia).not.toHaveBeenCalled();
  });

  test.each(["light", "dark"] as const)("en el servidor con %s: un solo botón", (theme) => {
    const host = document.createElement("div");
    host.innerHTML = renderToString(<ThemeSwitch theme={theme} label={LABEL} />);
    const found = host.querySelectorAll("[role='switch']");
    expect(found).toHaveLength(1);
    expect(found[0]!.getAttribute("aria-checked")).toBe(String(theme === "dark"));
    expect(host.querySelector(".theme-if-light, .theme-if-dark")).toBeNull();
  });

  test("hidrata sin desajustes con Sistema y sistema oscuro, y queda un solo botón", async () => {
    system.dark = true;
    const ui = <ThemeSwitch theme="system" label={LABEL} />;
    const container = document.createElement("div");
    container.innerHTML = renderToString(ui);
    document.body.append(container);
    const onRecoverableError = vi.fn();
    const consoleError = vi.spyOn(console, "error");
    let root: Root | undefined;
    await act(async () => {
      root = hydrateRoot(container, ui, { onRecoverableError });
    });
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
    const found = container.querySelectorAll("[role='switch']");
    expect(found).toHaveLength(1);
    expect(found[0]!.getAttribute("aria-checked")).toBe("true");
    await act(async () => root!.unmount());
    container.remove();
  });

  test.each([
    ["dark", "light"],
    ["system", "dark"],
  ] as const)("al pasar de %s a %s es el mismo botón y no pierde el foco", (from, to) => {
    const { rerender } = render(<ThemeSwitch theme={from} label={LABEL} />);
    const before = only();
    before.focus();
    rerender(<ThemeSwitch theme={to} label={LABEL} />);
    expect(only()).toBe(before);
    expect(document.activeElement).toBe(before);
    expect(before.getAttribute("aria-checked")).toBe(String(to === "dark"));
  });

  test.each([" ", "{Enter}"])("con el teclado («%s») se activa", async (key) => {
    render(<ThemeSwitch theme="light" label={LABEL} />);
    only().focus();
    await userEvent.keyboard(key);
    expect(await sent(actions.setTheme, "theme")).toBe("dark");
  });
});

describe("interruptor de idioma", () => {
  test.each([
    ["es", "false", "en"],
    ["en", "true", "es"],
  ] as const)("en %s: aria-checked=%s y envía %s", async (locale, checked, next) => {
    state.locale = locale;
    render(await LocaleSwitch());
    expect(only().getAttribute("aria-checked")).toBe(checked);
    await userEvent.click(only());
    expect(await sent(actions.setLocale, "locale")).toBe(next);
    expect(actions.setTheme).not.toHaveBeenCalled();
  });
});

describe.each(["es", "en"] as const)("accesibilidad y textos (%s)", (locale) => {
  const texts = () => catalogs[locale].Login.preferences;

  function expectAccessibleSwitch(button: HTMLButtonElement) {
    expect(button.type).toBe("submit");
    expect(button.className).toContain("touch-target");
    // El foco visible es la regla global :focus-visible: no se anula.
    expect(button.className).not.toMatch(/outline-(none|hidden|0)/);
    expect(button.querySelector("[aria-hidden='true']")).toBeTruthy();
  }

  test("tema: el nombre accesible es la etiqueta visible", () => {
    render(<ThemeSwitch theme="light" label={texts().darkTheme} />);
    const button = screen.getByRole("switch", { name: texts().darkTheme }) as HTMLButtonElement;
    expect(button.textContent).toBe(texts().darkTheme);
    expect(button.getAttribute("aria-label")).toBeNull();
    expectAccessibleSwitch(button);
  });

  test("idioma: «ES» y «EN» a la vista y nombre del catálogo", async () => {
    state.locale = locale;
    render(await LocaleSwitch());
    const button = screen.getByRole("switch", { name: texts().english }) as HTMLButtonElement;
    expect(button.textContent).toBe("ESEN");
    expectAccessibleSwitch(button);
  });

  test("el grupo tiene nombre, es discreto y centrado al pie de la tarjeta, y recibe el tema guardado", async () => {
    state.locale = locale;
    state.theme = "dark";
    const group = await LoginPreferences();
    expect(group.props.role).toBe("group");
    expect(group.props["aria-label"]).toBe(texts().group);
    for (const token of ["justify-center", "flex-wrap", "text-body-sm", "text-ink-muted"]) {
      expect(group.props.className).toContain(token);
    }
    // Va dentro de la tarjeta: ocupa su ancho, sin limitarlo por su cuenta.
    expect(group.props.className).toContain("w-full");
    expect(group.props.className).not.toContain("max-w-");
    const [theme, language] = group.props.children;
    expect(theme.type).toBe(ThemeSwitch);
    expect(theme.props).toEqual({ theme: "dark", label: texts().darkTheme });
    expect(language.type).toBe(LocaleSwitch);
  });

  test("sin cookie de tema, el grupo pasa «system»", async () => {
    state.locale = locale;
    const group = await LoginPreferences();
    expect(group.props.children[0].props.theme).toBe("system");
  });
});

test("el login usa sus interruptores y el layout raíz aplica la cookie", () => {
  const read = (file: string) =>
    readFileSync(path.resolve(import.meta.dirname, "../../src", file), "utf8");
  expect(read("app/login/page.tsx")).toContain("<LoginPreferences");
  const preferences = read("components/LoginPreferences.tsx");
  expect(preferences).toContain("<ThemeSwitch ");
  expect(preferences).toContain("<LocaleSwitch ");
  expect(read("app/layout.tsx")).toContain("getCurrentTheme");
});

test("textos exactos de las preferencias en es y en", () => {
  expect(catalogs.es.Login.preferences).toEqual({
    group: "Preferencias de pantalla",
    darkTheme: "Tema oscuro",
    english: "ES / EN: interfaz en inglés",
  });
  expect(catalogs.en.Login.preferences).toEqual({
    group: "Display preferences",
    darkTheme: "Dark theme",
    english: "ES / EN: interface in English",
  });
});

test("cambiar de idioma no borra lo escrito en el formulario de acceso", async () => {
  const { rerender } = renderIntl(<LoginForm />, "es");
  const email = screen.getByLabelText(catalogs.es.Login.email) as HTMLInputElement;
  const password = screen.getByLabelText(catalogs.es.Login.password) as HTMLInputElement;
  await userEvent.type(email, "tecnico@demo-a.test");
  await userEvent.type(password, "clave-ficticia");
  rerender(
    <NextIntlClientProvider locale="en" messages={catalogs.en} timeZone="Europe/Madrid">
      <LoginForm />
    </NextIntlClientProvider>,
  );
  expect(screen.getByLabelText(catalogs.en.Login.email)).toBe(email);
  expect(email.value).toBe("tecnico@demo-a.test");
  expect(password.value).toBe("clave-ficticia");
});

describe("acciones reales que reutilizan los interruptores", () => {
  const real = () => vi.importActual<typeof import("@/i18n/actions")>("@/i18n/actions");
  const form = (name: string, value: string) => {
    const data = new FormData();
    data.set(name, value);
    return data;
  };

  test("setTheme y setLocale guardan la cookie y revalidan el layout", async () => {
    const { setTheme, setLocale } = await real();
    await setTheme(form("theme", "dark"));
    await setLocale(form("locale", "en"));
    expect(state.cookiesSet).toEqual([
      ["aeris_theme", "dark"],
      ["NEXT_LOCALE", "en"],
    ]);
    expect(state.revalidated).toEqual([
      ["/", "layout"],
      ["/", "layout"],
    ]);
  });

  test("un valor no válido no escribe nada", async () => {
    const { setTheme, setLocale } = await real();
    await setTheme(form("theme", "sepia"));
    await setLocale(form("locale", "fr"));
    expect(state.cookiesSet).toEqual([]);
    expect(state.revalidated).toEqual([]);
  });
});
