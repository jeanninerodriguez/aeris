import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { UserMenu } from "@/components/UserMenu";
import { catalogs, renderIntl } from "./helpers/intl";
import { server } from "./server";

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const actions = vi.hoisted(() => ({
  setTheme: vi.fn(async (formData: FormData) => void formData),
  setLocale: vi.fn(async (formData: FormData) => void formData),
}));
vi.mock("@/i18n/actions", () => actions);

type Role = "admin" | "manager" | "technician";
type Options = {
  roles?: Role[];
  tenantName?: string | null;
  theme?: "system" | "light" | "dark";
  variant?: "header" | "sidebar";
};

const element = ({ roles = ["manager"], tenantName = "Climas Norte", theme = "light", variant }: Options) => (
  <UserMenu name="Marta Ruiz" tenantName={tenantName} roles={roles} theme={theme} variant={variant} />
);

beforeEach(() => {
  router.replace.mockClear();
  router.refresh.mockClear();
  actions.setTheme.mockReset();
  actions.setLocale.mockReset();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe.each([["es"], ["en"]] as const)("UserMenu (%s)", (locale) => {
  const m = catalogs[locale];
  const other = locale === "es" ? "en" : "es";
  const LANGUAGE = m.Header.language.legend;
  const THEME = m.Header.theme.legend;
  const languageName = m.UserMenu.languages[locale];
  const rowName = (label: string, value: string) =>
    m.UserMenu.rowValue.replace("{label}", label).replace("{value}", value);
  const backName = (section: string) => m.UserMenu.back.replace("{section}", section);

  const trigger = () =>
    screen.getByRole("button", { name: m.UserMenu.open.replace("{name}", "Marta Ruiz") });
  const mainMenu = () => screen.getByRole("menu", { name: m.UserMenu.label });
  const languageRow = () => screen.getByRole("menuitem", { name: rowName(LANGUAGE, languageName) });
  const themeRow = (value: "system" | "light" | "dark" = "light") =>
    screen.getByRole("menuitem", { name: rowName(THEME, m.Header.theme[value]) });
  const logout = () => screen.getByRole("menuitem", { name: m.Shell.logout });
  const submenu = (name: string) => screen.getByRole("menu", { name });
  const querySubmenu = (name: string) => screen.queryByRole("menu", { name });
  const radios = (name: string) => within(submenu(name)).getAllByRole("menuitemradio");
  const focused = () => document.activeElement;

  async function open(options: Options = {}) {
    const user = userEvent.setup();
    const view = renderIntl(element(options), locale);
    await user.click(trigger());
    return { user, view };
  }

  describe("apertura y cabecera", () => {
    test("cerrado por defecto; el botón mide al menos 44 px y anuncia aria-expanded y aria-haspopup", () => {
      renderIntl(element({}), locale);
      expect(trigger().getAttribute("aria-expanded")).toBe("false");
      expect(trigger().getAttribute("aria-haspopup")).toBe("menu");
      expect(trigger().className).toContain("touch-target");
      expect(screen.queryByText("Marta Ruiz")).toBeNull();
      expect(screen.queryByRole("menu")).toBeNull();
    });

    test("al abrir: role=menu con Idioma, Tema y «Cerrar sesión», y el foco en la primera fila", async () => {
      await open();
      expect(trigger().getAttribute("aria-expanded")).toBe("true");
      expect(within(mainMenu()).getAllByRole("menuitem")).toEqual([languageRow(), themeRow(), logout()]);
      expect(focused()).toBe(languageRow());
    });

    test("ya no hay interruptor de idioma ni botones de tema", async () => {
      await open();
      expect(screen.queryByRole("switch")).toBeNull();
      expect(screen.queryAllByRole("button")).toEqual([trigger()]);
    });

    test("cabecera: nombre a 14 px semibold; debajo, rol y después empresa, en gris de 12 px", async () => {
      await open();
      const name = screen.getByText("Marta Ruiz");
      expect(name.classList.contains("text-body-sm")).toBe(true);
      expect(name.classList.contains("font-semibold")).toBe(true);
      const role = screen.getByText(m.UserMenu.roles.manager);
      const tenant = screen.getByText("Climas Norte");
      for (const line of [role, tenant]) {
        expect(line.tagName).toBe("P");
        expect(line.classList.contains("text-label")).toBe(true);
        expect(line.classList.contains("text-ink-muted")).toBe(true);
      }
      expect(name.compareDocumentPosition(role) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(role.compareDocumentPosition(tenant) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      // La cabecera no es parte del menú.
      expect(mainMenu().contains(name)).toBe(false);
    });

    test("cada línea de la cabecera va en una fila, cortada con «…» y completa en title", async () => {
      await open({ roles: ["manager", "technician"] });
      const roles = `${m.UserMenu.roles.manager} / ${m.UserMenu.roles.technician}`;
      for (const text of ["Marta Ruiz", roles, "Climas Norte"]) {
        const line = screen.getByText(text);
        expect(line.classList.contains("truncate"), text).toBe(true);
        expect(line.getAttribute("title"), text).toBe(text);
      }
    });

    test("sin empresa solo salen el nombre y el rol", async () => {
      await open({ tenantName: null });
      const header = screen.getByText("Marta Ruiz").parentElement!;
      expect(header.querySelectorAll("p")).toHaveLength(2);
    });

    test("filas con el valor actual y un chevron; anuncian submenú cerrado", async () => {
      await open({ theme: "dark" });
      for (const [row, label, value] of [
        [languageRow(), LANGUAGE, languageName],
        [themeRow("dark"), THEME, m.Header.theme.dark],
      ] as const) {
        expect(within(row).getByText(label)).toBeTruthy();
        const shown = within(row).getByText(value);
        expect(shown.className).toContain("text-ink-muted");
        expect(row.getAttribute("aria-haspopup")).toBe("menu");
        expect(row.getAttribute("aria-expanded")).toBe("false");
        // Icono delante y chevron al final.
        expect(row.querySelectorAll("svg[aria-hidden='true']")).toHaveLength(2);
        expect(row.lastElementChild!.tagName.toLowerCase()).toBe("svg");
      }
    });
  });

  describe("teclado en el menú principal", () => {
    test("flechas arriba y abajo recorren las filas en bucle; Inicio y Fin van a los extremos", async () => {
      const { user } = await open();
      await user.keyboard("{ArrowDown}");
      expect(focused()).toBe(themeRow());
      await user.keyboard("{ArrowDown}");
      expect(focused()).toBe(logout());
      await user.keyboard("{ArrowDown}");
      expect(focused()).toBe(languageRow());
      await user.keyboard("{ArrowUp}");
      expect(focused()).toBe(logout());
      await user.keyboard("{Home}");
      expect(focused()).toBe(languageRow());
      await user.keyboard("{End}");
      expect(focused()).toBe(logout());
    });

    test("las filas no entran en el orden de tabulación: se recorren con flechas", async () => {
      await open();
      for (const item of within(mainMenu()).getAllByRole("menuitem")) expect(item.tabIndex).toBe(-1);
    });

    test.each([
      ["{ArrowDown}", 0],
      ["{ArrowUp}", 2],
    ] as const)("%s en el botón abre el menú con el foco en la fila %i", async (key, index) => {
      const user = userEvent.setup();
      renderIntl(element({}), locale);
      trigger().focus();
      await user.keyboard(key);
      expect(focused()).toBe(within(mainMenu()).getAllByRole("menuitem")[index]);
    });

    test("Esc cierra el menú y devuelve el foco al botón", async () => {
      const { user } = await open();
      await user.keyboard("{Escape}");
      expect(screen.queryByRole("menu")).toBeNull();
      expect(focused()).toBe(trigger());
    });

    test("Tab cierra el menú", async () => {
      const { user } = await open();
      await user.tab();
      expect(screen.queryByRole("menu")).toBeNull();
    });

    test("un clic fuera cierra el menú, también con un submenú abierto", async () => {
      const { user } = await open();
      await user.click(document.body);
      expect(screen.queryByRole("menu")).toBeNull();
      await user.click(trigger());
      await user.click(languageRow());
      await user.click(document.body);
      expect(screen.queryByRole("menu")).toBeNull();
    });

    test("al reabrir, ningún submenú sigue abierto", async () => {
      const { user } = await open();
      await user.click(languageRow());
      await user.click(trigger());
      await user.click(trigger());
      expect(screen.getAllByRole("menu")).toHaveLength(1);
    });
  });

  describe("submenú lateral (escritorio)", () => {
    test.each(["{ArrowRight}", "{Enter}", " "])(
      "«%s» abre el submenú de idioma con el foco en la opción activa",
      async (key) => {
        const { user } = await open();
        await user.keyboard(key);
        expect(languageRow().getAttribute("aria-expanded")).toBe("true");
        expect(languageRow().getAttribute("aria-controls")).toBe(submenu(LANGUAGE).id);
        // Lateral: el menú principal sigue a la vista.
        expect(mainMenu()).toBeTruthy();
        const options = radios(LANGUAGE);
        expect(options.map((o) => o.textContent)).toEqual(
          locale === "es" ? ["Español✓", "English"] : ["Español", "English✓"],
        );
        expect(options.map((o) => o.getAttribute("aria-checked"))).toEqual(
          locale === "es" ? ["true", "false"] : ["false", "true"],
        );
        expect(focused()).toBe(options[locale === "es" ? 0 : 1]);
      },
    );

    test("cada idioma se escribe en su idioma y lleva su atributo lang", async () => {
      const { user } = await open();
      await user.click(languageRow());
      expect(within(submenu(LANGUAGE)).getByText("Español").getAttribute("lang")).toBe("es");
      expect(within(submenu(LANGUAGE)).getByText("English").getAttribute("lang")).toBe("en");
    });

    test("tema: tres opciones con icono y texto; solo la activa lleva ✓ y aria-checked", async () => {
      const { user } = await open({ theme: "system" });
      await user.click(themeRow("system"));
      const options = radios(THEME);
      const { light, dark, system } = m.Header.theme;
      expect(options.map((o) => o.textContent)).toEqual([light, dark, `${system}✓`]);
      expect(options.map((o) => o.getAttribute("aria-checked"))).toEqual(["false", "false", "true"]);
      for (const option of options) {
        expect(option.querySelector("svg[aria-hidden='true']")).toBeTruthy();
      }
      // El ✓ es decorativo: lo que se anuncia es aria-checked.
      expect(within(options[2]!).getByText("✓").getAttribute("aria-hidden")).toBe("true");
      expect(focused()).toBe(options[2]);
    });

    test("flechas dentro del submenú en bucle, sin salir de él", async () => {
      const { user } = await open();
      await user.keyboard("{ArrowDown}{ArrowRight}");
      const [light, dark, system] = radios(THEME);
      expect(focused()).toBe(light);
      await user.keyboard("{ArrowDown}");
      expect(focused()).toBe(dark);
      await user.keyboard("{ArrowDown}{ArrowDown}");
      expect(focused()).toBe(light);
      await user.keyboard("{ArrowUp}");
      expect(focused()).toBe(system);
    });

    test.each(["{ArrowLeft}", "{Escape}"])(
      "«%s» cierra solo el submenú y devuelve el foco a su fila",
      async (key) => {
        const { user } = await open();
        await user.keyboard("{ArrowDown}{ArrowRight}");
        await user.keyboard(key);
        expect(querySubmenu(THEME)).toBeNull();
        expect(mainMenu()).toBeTruthy();
        expect(focused()).toBe(themeRow());
        expect(themeRow().getAttribute("aria-expanded")).toBe("false");
        // Un segundo Esc cierra ya el menú.
        await user.keyboard("{Escape}");
        expect(screen.queryByRole("menu")).toBeNull();
        expect(focused()).toBe(trigger());
      },
    );

    test("hover con ratón abre el submenú sin robar el foco", async () => {
      const { user } = await open();
      const before = focused();
      await user.hover(themeRow());
      expect(submenu(THEME)).toBeTruthy();
      expect(focused()).toBe(before);
    });

    test("hover en otra fila cambia de submenú, y en «Cerrar sesión» lo cierra (con un respiro)", async () => {
      const { user } = await open();
      await user.hover(languageRow());
      await user.hover(themeRow());
      await waitFor(() => expect(querySubmenu(LANGUAGE)).toBeNull());
      expect(submenu(THEME)).toBeTruthy();
      await user.hover(logout());
      await waitFor(() => expect(querySubmenu(THEME)).toBeNull());
    });

    test("cruzar otra fila camino del submenú no lo cierra", async () => {
      const { user } = await open();
      await user.hover(languageRow());
      await user.hover(themeRow());
      await user.hover(radios(LANGUAGE)[0]!);
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(submenu(LANGUAGE)).toBeTruthy();
      expect(querySubmenu(THEME)).toBeNull();
    });

    test("si el hover cierra un submenú que tenía el foco, el foco vuelve a su fila", async () => {
      const { user } = await open();
      await user.keyboard("{ArrowRight}");
      await user.hover(logout());
      await waitFor(() => expect(querySubmenu(LANGUAGE)).toBeNull());
      expect(focused()).toBe(languageRow());
    });

    test("con el foco en un submenú, pasar el ratón a la otra fila abre el suyo y no se cierra", async () => {
      const { user } = await open();
      await user.keyboard("{ArrowRight}");
      await user.hover(themeRow());
      await waitFor(() => expect(querySubmenu(LANGUAGE)).toBeNull());
      expect(submenu(THEME)).toBeTruthy();
      expect(focused()).toBe(themeRow());
    });

    test("mover el foco a otra fila cierra el submenú abierto con hover", async () => {
      const { user } = await open();
      await user.hover(languageRow());
      await user.keyboard("{ArrowDown}");
      expect(querySubmenu(LANGUAGE)).toBeNull();
      expect(focused()).toBe(themeRow());
    });

    test("un clic tras el hover no lo cierra, y un segundo clic tampoco", async () => {
      const { user } = await open();
      await user.click(languageRow());
      expect(submenu(LANGUAGE)).toBeTruthy();
      await user.click(languageRow());
      expect(submenu(LANGUAGE)).toBeTruthy();
    });

    test("con el dedo, un toque abre el submenú y no lo cierra a la vez", async () => {
      const { user } = await open();
      await user.pointer({ keys: "[TouchA]", target: themeRow() });
      expect(submenu(THEME)).toBeTruthy();
      expect(themeRow().getAttribute("aria-expanded")).toBe("true");
    });

    test("se abre a la izquierda y sube si no cabe a la derecha ni por abajo", async () => {
      vi.stubGlobal("innerWidth", 800);
      vi.stubGlobal("innerHeight", 500);
      const rect = (left: number, top: number, width: number, height: number) =>
        ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;
      vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
        this: HTMLElement,
      ) {
        if (this.hasAttribute("data-menu-popup")) return rect(520, 300, 240, 190);
        if (this.hasAttribute("data-submenu-popup")) return rect(0, 0, 240, 130);
        return rect(528, 440, 224, 40);
      });
      const { user } = await open();
      await user.click(languageRow());
      const popup = submenu(LANGUAGE).closest<HTMLElement>("[data-submenu-popup]")!;
      expect(popup.dataset.side).toBe("left");
      expect(popup.style.left).toBe("-244px");
      // 500 - 8 - 130 = 362 en pantalla; el menú empieza en 300.
      expect(popup.style.top).toBe("62px");
    });
  });

  describe("selección", () => {
    test.each([
      ["light", "dark"],
      ["dark", "system"],
      ["system", "light"],
    ] as const)("con %s activo, elegir %s llama a setTheme y vuelve a la fila", async (from, to) => {
      const { user } = await open({ theme: from });
      await user.click(themeRow(from));
      await user.click(within(submenu(THEME)).getByRole("menuitemradio", { name: m.Header.theme[to] }));
      await waitFor(() => expect(actions.setTheme).toHaveBeenCalledTimes(1));
      expect(actions.setTheme.mock.calls[0]![0].get("theme")).toBe(to);
      expect(actions.setLocale).not.toHaveBeenCalled();
      expect(querySubmenu(THEME)).toBeNull();
      expect(focused()).toBe(themeRow(from));
    });

    test.each(["{Enter}", " "])("«%s» activa la opción de idioma enfocada", async (key) => {
      const { user } = await open();
      await user.keyboard("{ArrowRight}{ArrowDown}");
      await user.keyboard(key);
      await waitFor(() => expect(actions.setLocale).toHaveBeenCalledTimes(1));
      expect(actions.setLocale.mock.calls[0]![0].get("locale")).toBe(other);
      expect(mainMenu()).toBeTruthy();
      expect(focused()).toBe(languageRow());
    });

    test("el valor de la fila sigue a la preferencia que llega del servidor", async () => {
      const { view } = await open({ theme: "light" });
      view.rerender(
        <NextIntlClientProvider locale={locale} messages={m} timeZone="Europe/Madrid">
          {element({ theme: "dark" })}
        </NextIntlClientProvider>,
      );
      expect(themeRow("dark")).toBeTruthy();
    });

    test("si no se puede guardar la preferencia, avisa y el menú sigue abierto", async () => {
      actions.setTheme.mockRejectedValueOnce(new Error("sin red"));
      const { user } = await open();
      await user.click(themeRow());
      await user.click(within(submenu(THEME)).getByRole("menuitemradio", { name: m.Header.theme.dark }));
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toBe(
        locale === "es"
          ? "No se ha podido guardar el cambio. Revisa la conexión e inténtalo de nuevo."
          : "The change couldn't be saved. Check your connection and try again.",
      );
      expect(mainMenu().contains(alert)).toBe(false);
    });
  });

  describe("vista móvil (< 768 px)", () => {
    beforeEach(() => {
      vi.stubGlobal("innerWidth", 360);
    });

    test("el submenú sustituye al contenido del menú, con la fila de volver arriba", async () => {
      const { user } = await open();
      await user.click(languageRow());
      expect(screen.getAllByRole("menu")).toHaveLength(1);
      expect(screen.queryByText("Marta Ruiz")).toBeNull();
      expect(screen.queryByRole("menuitem", { name: m.Shell.logout })).toBeNull();
      const back = within(submenu(LANGUAGE)).getByRole("menuitem", { name: backName(LANGUAGE) });
      expect(back.textContent).toBe(LANGUAGE);
      expect(back.querySelector("svg[aria-hidden='true']")).toBeTruthy();
      expect(submenu(LANGUAGE).querySelector("[role^='menuitem']")).toBe(back);
      // El nombre accesible contiene el texto visible.
      expect(backName(LANGUAGE)).toContain(LANGUAGE);
      expect(document.querySelector("[data-submenu-popup]")).toBeNull();
      expect(focused()).toBe(radios(LANGUAGE)[locale === "es" ? 0 : 1]);
    });

    test.each(["{Enter}", " "])("«%s» en la fila de volver regresa a su fila", async (key) => {
      const { user } = await open();
      await user.keyboard("{ArrowDown}{Enter}");
      await user.keyboard("{ArrowUp}");
      expect(focused()).toBe(screen.getByRole("menuitem", { name: backName(THEME) }));
      await user.keyboard(key);
      expect(querySubmenu(THEME)).toBeNull();
      expect(screen.getByText("Marta Ruiz")).toBeTruthy();
      expect(focused()).toBe(themeRow());
    });

    test("las flechas recorren también la fila de volver", async () => {
      const { user } = await open();
      await user.keyboard("{ArrowDown}{ArrowRight}");
      const back = screen.getByRole("menuitem", { name: backName(THEME) });
      await user.keyboard("{End}{ArrowDown}");
      expect(focused()).toBe(back);
      await user.keyboard("{ArrowUp}");
      expect(focused()).toBe(radios(THEME).at(-1));
    });

    test.each(["{ArrowLeft}", "{Escape}"])("«%s» vuelve al menú principal", async (key) => {
      const { user } = await open();
      await user.keyboard("{ArrowDown}{ArrowRight}");
      await user.keyboard(key);
      expect(querySubmenu(THEME)).toBeNull();
      expect(focused()).toBe(themeRow());
    });

    test("tocar la fila y tocar volver no cierran el menú", async () => {
      const { user } = await open();
      await user.pointer({ keys: "[TouchA]", target: themeRow() });
      await user.pointer({ keys: "[TouchA]", target: screen.getByRole("menuitem", { name: backName(THEME) }) });
      expect(mainMenu()).toBeTruthy();
      expect(trigger().getAttribute("aria-expanded")).toBe("true");
    });

    test("el hover no sustituye el contenido", async () => {
      const { user } = await open();
      await user.hover(themeRow());
      expect(querySubmenu(THEME)).toBeNull();
    });
  });

  describe("cerrar sesión", () => {
    test("llama a la API y lleva a /login", async () => {
      const calls: string[] = [];
      server.use(
        http.post("*/api/v1/auth/logout", ({ request }) => {
          calls.push(request.method);
          return new HttpResponse(null, { status: 204 });
        }),
      );
      const { user } = await open();
      await user.click(logout());
      await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login"));
      expect(calls).toEqual(["POST"]);
    });

    test("si la API falla, avisa fuera del menú y no sale de la pantalla", async () => {
      server.use(http.post("*/api/v1/auth/logout", () => new HttpResponse(null, { status: 503 })));
      const { user } = await open();
      await user.keyboard("{End}{Enter}");
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toBe(m.Shell.logoutFailed);
      expect(mainMenu().contains(alert)).toBe(false);
      expect(router.replace).not.toHaveBeenCalled();
    });

    test("solo el icono va en rojo de alerta; la separa una línea", async () => {
      await open();
      const row = logout();
      expect(row.querySelector("svg")!.parentElement!.classList.contains("text-estado-alerta")).toBe(true);
      expect(row.classList.contains("text-estado-alerta")).toBe(false);
      const separators = screen.getAllByRole("separator");
      expect(separators).toHaveLength(2);
      for (const separator of separators) expect(separator.className).toContain("border-line");
      expect(separators.at(-1)!.nextElementSibling!.contains(row)).toBe(true);
    });
  });

  describe("medidas y estilo", () => {
    function expectRow(item: HTMLElement) {
      const tokens = ["h-10", "pointer-coarse:h-11", "w-full", "gap-2", "px-2"];
      for (const token of [...tokens, "text-body-sm", "text-ink"]) {
        expect(item.classList.contains(token), token).toBe(true);
      }
      // 44 px solo al tacto: nunca un h-11 sin prefijo.
      expect(item.classList.contains("h-11")).toBe(false);
      expect(item.className).not.toMatch(/touch-target|\bpy-/);
      // Columna de iconos: el primer hijo es siempre un hueco de 16 px.
      expect(item.firstElementChild!.classList.contains("w-4")).toBe(true);
      // Foco visible: la regla global de 2 px, hacia dentro para que no se corte; nunca se anula.
      expect(item.className).toContain("focus-visible:-outline-offset-2");
      expect(item.className).not.toMatch(/outline-(none|hidden|0)/);
      for (const icon of item.querySelectorAll("svg")) expect(icon.getAttribute("width")).toBe("16");
    }

    test("240 px y todas las filas iguales: 40 px (44 al tacto), 14 px e iconos de 16 px en columna", async () => {
      const { user } = await open();
      const popup = document.querySelector<HTMLElement>("[data-menu-popup]")!;
      expect(popup.classList.contains("w-60")).toBe(true);
      for (const item of within(mainMenu()).getAllByRole("menuitem")) expectRow(item);
      for (const row of [languageRow(), themeRow()]) {
        await user.click(row);
        expect(document.querySelector("[data-submenu-popup]")!.classList.contains("w-60")).toBe(true);
        for (const option of screen.getAllByRole("menuitemradio")) expectRow(option);
      }
    });

    test("en móvil, la fila de volver y las opciones miden lo mismo", async () => {
      vi.stubGlobal("innerWidth", 360);
      const { user } = await open();
      await user.click(themeRow());
      expectRow(screen.getByRole("menuitem", { name: backName(THEME) }));
      for (const option of screen.getAllByRole("menuitemradio")) expectRow(option);
    });

    test("cabecera: bajo el botón, alineado a la derecha y sin pasar del alto de pantalla", async () => {
      await open();
      const popup = document.querySelector<HTMLElement>("[data-menu-popup]")!;
      for (const token of ["top-full", "right-0"]) expect(popup.classList.contains(token)).toBe(true);
      expect(popup.className).toContain("max-w-[calc(100vw-2rem)]");
      expect(popup.parentElement!.classList.contains("relative")).toBe(true);
      const box = popup.firstElementChild!;
      expect(box.className).toMatch(/max-h-\[calc\(100dvh-/);
      expect(box.classList.contains("overflow-y-auto")).toBe(true);
    });

    test("variante sidebar: fila con avatar, nombre y rol; el menú se abre hacia arriba", async () => {
      const user = userEvent.setup();
      renderIntl(element({ variant: "sidebar" }), locale);
      const button = trigger();
      expect(button.className).toContain("w-full");
      expect(button.className).toContain("hover:bg-hielo/10");
      expect(button.className).toContain("focus-visible:outline-cian-claro");
      expect(within(button).getByText("Marta Ruiz").className).toContain("text-hielo");
      expect(within(button).getByText(m.UserMenu.roles.manager).className).toContain("text-hielo/80");
      await user.click(button);
      const popup = document.querySelector<HTMLElement>("[data-menu-popup]")!;
      for (const token of ["bottom-full", "left-2", "w-60"]) expect(popup.classList.contains(token)).toBe(true);
      await user.keyboard("{Escape}");
      expect(screen.queryByRole("menu")).toBeNull();
      expect(focused()).toBe(button);
    });
  });
});

test("catálogos del menú: mismas claves en es y en, e idiomas con su propio nombre", () => {
  expect(Object.keys(catalogs.es.UserMenu).sort()).toEqual(Object.keys(catalogs.en.UserMenu).sort());
  for (const locale of ["es", "en"] as const) {
    expect(Object.keys(catalogs[locale].UserMenu.roles).sort()).toEqual(["admin", "manager", "technician"]);
    expect(catalogs[locale].UserMenu.languages).toEqual({ es: "Español", en: "English" });
  }
  expect(catalogs.es.Header.theme).toEqual({ legend: "Tema", system: "Sistema", light: "Claro", dark: "Oscuro" });
  expect(catalogs.en.Header.theme).toEqual({ legend: "Theme", system: "System", light: "Light", dark: "Dark" });
});
