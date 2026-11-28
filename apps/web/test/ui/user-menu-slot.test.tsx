import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { UserMenu } from "@/components/UserMenu";
import { UserMenuSlot } from "@/components/UserMenuSlot";

// El hueco de servidor del menú de usuario: lee el tema guardado y se lo pasa al menú (cliente).
const state = vi.hoisted(() => ({ theme: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "aeris_theme" && state.theme !== undefined ? { value: state.theme } : undefined,
  }),
}));
vi.mock("@/i18n/actions", () => ({ setTheme: async () => {}, setLocale: async () => {} }));

beforeEach(() => {
  state.theme = undefined;
});

const props = { name: "Marta Ruiz", tenantName: "Climas Norte", roles: ["manager"] as const };

describe("UserMenuSlot", () => {
  test.each([
    [undefined, "system"],
    ["dark", "dark"],
    ["light", "light"],
    ["sepia", "system"],
  ])("cookie %s: el menú recibe el tema %s", async (cookie, theme) => {
    state.theme = cookie;
    for (const variant of ["header", "sidebar"] as const) {
      const element = await UserMenuSlot({ ...props, variant });
      expect(element.type).toBe(UserMenu);
      expect(element.props).toEqual({ ...props, variant, theme });
    }
  });
});

const SRC = path.resolve(import.meta.dirname, "../../src");

test.each([
  "components/LocaleSwitcher.tsx",
  "components/ThemeSwitcher.tsx",
  "components/SegmentedControl.tsx",
  "components/LogoutButton.tsx",
])("%s ya no existe", (file) => {
  expect(() => readFileSync(path.join(SRC, file))).toThrow();
});

test("los interruptores de idioma y tema se quedan solo en el login", () => {
  for (const file of ["UserMenuSlot.tsx", "UserMenu.tsx", "user-menu/UserMenuPanel.tsx"]) {
    const source = readFileSync(path.join(SRC, "components", file), "utf8");
    expect(source, file).not.toMatch(/LocaleSwitch|ThemeSwitch|SwitchControl/);
  }
});
