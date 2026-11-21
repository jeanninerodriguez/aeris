import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { UserMenu } from "@/components/UserMenu";
import { catalogs, renderIntl } from "./helpers/intl";
import { server } from "./server";

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

function renderMenu(locale: "es" | "en" = "es") {
  return renderIntl(
    <UserMenu name="Marta Ruiz" tenantName="Climas Norte">
      <p>preferencias</p>
    </UserMenu>,
    locale,
  );
}

describe.each([["es"], ["en"]] as const)("UserMenu (%s)", (locale) => {
  const m = catalogs[locale];
  const trigger = () =>
    screen.getByRole("button", { name: m.UserMenu.open.replace("{name}", "Marta Ruiz") });

  beforeEach(() => {
    router.replace.mockClear();
    router.refresh.mockClear();
  });

  test("cerrado por defecto; el botón mide al menos 44 px y anuncia aria-expanded", () => {
    renderMenu(locale);
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(trigger().className).toContain("touch-target");
    expect(screen.queryByText("Climas Norte")).toBeNull();
    expect(screen.queryByRole("button", { name: m.Shell.logout })).toBeNull();
  });

  test("al abrir muestra nombre, empresa, preferencias y «Cerrar sesión»", async () => {
    renderMenu(locale);
    await userEvent.click(trigger());
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Marta Ruiz")).toBeTruthy();
    expect(screen.getByText("Climas Norte")).toBeTruthy();
    expect(screen.getByText("preferencias")).toBeTruthy();
    expect(screen.getByRole("button", { name: m.Shell.logout })).toBeTruthy();
  });

  test("Esc cierra y devuelve el foco al botón", async () => {
    renderMenu(locale);
    await userEvent.click(trigger());
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByText("Climas Norte")).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  test("un clic fuera cierra el menú", async () => {
    renderMenu(locale);
    await userEvent.click(trigger());
    await userEvent.click(document.body);
    expect(screen.queryByText("Climas Norte")).toBeNull();
  });

  test("«Cerrar sesión» llama a la API y lleva a /login", async () => {
    const calls: string[] = [];
    server.use(
      http.post("*/api/v1/auth/logout", ({ request }) => {
        calls.push(request.method);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderMenu(locale);
    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole("button", { name: m.Shell.logout }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login"));
    expect(calls).toEqual(["POST"]);
  });

  test("si la API falla, avisa y no sale de la pantalla", async () => {
    server.use(http.post("*/api/v1/auth/logout", () => new HttpResponse(null, { status: 503 })));
    renderMenu(locale);
    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole("button", { name: m.Shell.logout }));
    expect((await screen.findByRole("alert")).textContent).toBe(m.Shell.logoutFailed);
    expect(router.replace).not.toHaveBeenCalled();
  });
});
