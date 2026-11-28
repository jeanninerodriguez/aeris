import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { UserMenu } from "@/components/UserMenu";
import { catalogs, renderIntl } from "./helpers/intl";
import { server } from "./server";

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

function renderMenu(locale: "es" | "en" = "es", roles: ("admin" | "manager" | "technician")[] = ["manager"]) {
  return renderIntl(
    <UserMenu name="Marta Ruiz" tenantName="Climas Norte" roles={roles}>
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
    expect(screen.queryByText("Marta Ruiz")).toBeNull();
    expect(screen.queryByRole("button", { name: m.Shell.logout })).toBeNull();
  });

  test("al abrir muestra nombre, empresa, preferencias y «Cerrar sesión»", async () => {
    renderMenu(locale);
    await userEvent.click(trigger());
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Marta Ruiz")).toBeTruthy();
    expect(screen.getByText(`${m.UserMenu.roles.manager} · Climas Norte`)).toBeTruthy();
    expect(screen.getByText("preferencias")).toBeTruthy();
    expect(screen.getByRole("button", { name: m.Shell.logout })).toBeTruthy();
  });

  test("Esc cierra y devuelve el foco al botón", async () => {
    renderMenu(locale);
    await userEvent.click(trigger());
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByText("Marta Ruiz")).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  test("un clic fuera cierra el menú", async () => {
    renderMenu(locale);
    await userEvent.click(trigger());
    await userEvent.click(document.body);
    expect(screen.queryByText("Marta Ruiz")).toBeNull();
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

  test("cabecera: inicial en círculo, nombre en 14 px / 600 y «rol · empresa» debajo, en 14 px apagado", async () => {
    renderMenu(locale);
    await userEvent.click(trigger());
    const name = screen.getByText("Marta Ruiz");
    expect(name.className).toContain("font-semibold");
    expect(name.classList.contains("text-body-sm")).toBe(true);
    const sub = screen.getByText(`${m.UserMenu.roles.manager} · Climas Norte`);
    expect(sub.className).toContain("text-body-sm");
    expect(sub.className).toContain("text-ink-muted");
    expect(name.compareDocumentPosition(sub) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const circle = screen.getAllByText("M").find((el) => el.className.includes("rounded-pill"));
    expect(circle).toBeTruthy();
  });

  test("varios roles se unen con « / » y sin empresa solo se muestra el rol", async () => {
    renderIntl(
      <UserMenu name="Marta Ruiz" tenantName={null} roles={["manager", "technician"]}>
        <p>preferencias</p>
      </UserMenu>,
      locale,
    );
    await userEvent.click(trigger());
    expect(
      screen.getByText(`${m.UserMenu.roles.manager} / ${m.UserMenu.roles.technician}`),
    ).toBeTruthy();
  });

  test("dos separadores de 1 px con el token line", async () => {
    renderMenu(locale);
    await userEvent.click(trigger());
    const separators = screen.getAllByRole("separator");
    expect(separators).toHaveLength(2);
    for (const separator of separators) expect(separator.className).toContain("border-line");
  });

  test("panel compacto: 240 px también en móvil, 14 px y alineado a la derecha bajo el botón", async () => {
    renderMenu(locale);
    await userEvent.click(trigger());
    const panel = screen.getByRole("group", { name: m.UserMenu.label });
    for (const name of ["w-60", "p-3", "gap-2", "right-0", "top-full", "text-body-sm"]) {
      expect(panel.classList.contains(name), name).toBe(true);
    }
    expect(panel.className).toContain("max-w-[calc(100vw-2rem)]");
    expect(panel.className).not.toMatch(/w-80|inset-x-/);
    // El contenedor es la referencia de posición en todos los anchos.
    expect(panel.parentElement!.classList.contains("relative")).toBe(true);
  });

  test("«Cerrar sesión» es una fila de ancho completo sin borde, con icono y hover en surface", async () => {
    renderMenu(locale);
    await userEvent.click(trigger());
    const logout = screen.getByRole("button", { name: m.Shell.logout });
    expect(logout.className).toContain("w-full");
    expect(logout.className).toContain("text-ink");
    expect(logout.className).toContain("hover:bg-surface");
    expect(logout.className).toContain("touch-target");
    expect(logout.classList.contains("text-body-sm")).toBe(true);
    expect(logout.className).not.toMatch(/\bborder/);
    expect(logout.querySelector("svg[aria-hidden='true']")).toBeTruthy();
  });

  test("«Cerrar sesión»: solo el icono va en rojo de alerta; el texto sigue en ink", async () => {
    renderMenu(locale);
    await userEvent.click(trigger());
    const logout = screen.getByRole("button", { name: m.Shell.logout });
    expect(logout.querySelector("svg")!.parentElement!.classList.contains("text-estado-alerta")).toBe(true);
    expect(logout.classList.contains("text-ink")).toBe(true);
    expect(logout.classList.contains("text-estado-alerta")).toBe(false);
    // La línea separadora va justo antes.
    const separator = screen.getAllByRole("separator").at(-1)!;
    expect(separator.nextElementSibling!.contains(logout)).toBe(true);
  });

  test("en el idioma contrario hay las mismas claves de rol", () => {
    expect(Object.keys(catalogs.es.UserMenu.roles).sort()).toEqual(["admin", "manager", "technician"]);
    expect(Object.keys(catalogs.en.UserMenu.roles).sort()).toEqual(["admin", "manager", "technician"]);
  });

  test("variante sidebar: fila con avatar, nombre y rol; el panel se abre hacia arriba", async () => {
    renderIntl(
      <UserMenu name="Marta Ruiz" tenantName="Climas Norte" roles={["manager"]} variant="sidebar">
        <p>preferencias</p>
      </UserMenu>,
      locale,
    );
    const button = trigger();
    expect(button.className).toContain("w-full");
    expect(button.className).toContain("hover:bg-hielo/10");
    expect(button.className).toContain("focus-visible:outline-cian-claro");
    expect(within(button).getByText("Marta Ruiz").className).toContain("text-hielo");
    expect(within(button).getByText(m.UserMenu.roles.manager).className).toContain("text-hielo/80");
    await userEvent.click(button);
    const panel = screen.getByRole("group", { name: m.UserMenu.label });
    expect(panel.className).toContain("bottom-full");
    expect(panel.classList.contains("w-60")).toBe(true);
    expect(panel.className).not.toContain("w-80");
    expect(panel.className).toContain("left-2");
    expect(screen.getByRole("button", { name: m.Shell.logout })).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("group", { name: m.UserMenu.label })).toBeNull();
    expect(document.activeElement).toBe(button);
  });
});
