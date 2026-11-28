import { readFileSync } from "node:fs";
import path from "node:path";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { UserMenuSlot } from "@/components/UserMenuSlot";
import { catalogs, renderIntl } from "./helpers/intl";

// Preferencias del menú de usuario. LocaleSwitch y ThemeSwitcher son componentes de servidor
// asíncronos (se prueban en login-preferences y theme-switcher): aquí van sustituidos.
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/components/LocaleSwitch", () => ({
  LocaleSwitch: () => <button type="button" data-testid="locale-switch" />,
}));
vi.mock("@/components/ThemeSwitcher", () => ({ ThemeSwitcher: () => <div data-testid="theme-switcher" /> }));

const SRC = path.resolve(import.meta.dirname, "../../src");

describe.each([["es", "header"], ["en", "header"], ["es", "sidebar"], ["en", "sidebar"]] as const)(
  "UserMenuSlot (%s, %s)",
  (locale, variant) => {
    const m = catalogs[locale];
    async function open() {
      renderIntl(
        <UserMenuSlot name="Marta Ruiz" tenantName="Climas Norte" roles={["manager"]} variant={variant} />,
        locale,
      );
      await userEvent.click(screen.getByRole("button", { name: m.UserMenu.open.replace("{name}", "Marta Ruiz") }));
      return screen.getByRole("group", { name: m.UserMenu.label });
    }

    test("fila de idioma: etiqueta a la izquierda y el interruptor del login a la derecha; después, el tema", async () => {
      const panel = await open();
      const label = within(panel).getByText(m.Header.language.legend);
      const row = label.parentElement!;
      for (const token of ["flex", "items-center", "justify-between"]) expect(row.className).toContain(token);
      const control = within(panel).getByTestId("locale-switch");
      expect(row.contains(control)).toBe(true);
      expect(row.firstElementChild).toBe(label);
      expect(row.lastElementChild!.contains(control)).toBe(true);
      const theme = within(panel).getByTestId("theme-switcher");
      expect(row.compareDocumentPosition(theme) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    test("todos los textos del panel van a 14 px", async () => {
      const panel = await open();
      expect(panel.className).toContain("text-body-sm");
      for (const element of [panel, ...panel.querySelectorAll("[class]")]) {
        expect(element.getAttribute("class")).not.toMatch(/(^|\s)text-(body(?!-sm)|base|lg|xl|label|caption)(\s|$)/);
      }
    });
  },
);

test("el selector segmentado de idioma ya no existe", () => {
  expect(() => readFileSync(path.join(SRC, "components/LocaleSwitcher.tsx"))).toThrow();
});

test("el interruptor de tema de dos estados se queda solo en el login", () => {
  const slot = readFileSync(path.join(SRC, "components/UserMenuSlot.tsx"), "utf8");
  expect(slot).toContain("<LocaleSwitch />");
  expect(slot).toContain("<ThemeSwitcher />");
  expect(slot).not.toMatch(/<ThemeSwitch\b/);
});
