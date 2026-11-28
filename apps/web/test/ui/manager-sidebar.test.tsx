import { readFileSync } from "node:fs";
import path from "node:path";
import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { ManagerBottomBar } from "@/components/manager/ManagerBottomBar";
import { ManagerShell } from "@/components/manager/ManagerShell";
import { ManagerSidebar } from "@/components/manager/ManagerSidebar";
import { MANAGER_NAV, TECHNICIAN_NAV_ITEM } from "@/lib/manager-nav";
import { catalogs, renderIntl } from "./helpers/intl";

const nav = vi.hoisted(() => ({ pathname: "/manager" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ refresh: () => undefined, push: () => undefined, replace: () => undefined }),
}));

const root = path.resolve(import.meta.dirname, "../..");
const read = (file: string) => readFileSync(path.resolve(root, file), "utf8");
const menu = <button type="button">MENU-USUARIO</button>;

beforeEach(() => {
  nav.pathname = "/manager";
});

function sidebar(locale: "es" | "en", over: { pending?: number | null; extra?: boolean } = {}) {
  return renderIntl(
    <ManagerSidebar
      items={MANAGER_NAV}
      extraItems={over.extra ? [TECHNICIAN_NAV_ITEM] : []}
      tenantName="Climas Norte"
      pending={over.pending ?? null}
      menu={menu}
    />,
    locale,
  );
}

describe.each([["es"], ["en"]] as const)("ManagerSidebar (%s)", (locale) => {
  const m = catalogs[locale].Manager.nav;

  test("aside de 224 px (plegado a 64 px en tablet), fondo carbon y borde derecho de 1 px", () => {
    sidebar(locale);
    const aside = screen.getByRole("complementary");
    for (const token of ["fixed", "hidden", "md:flex", "md:w-(--sidebar-w-collapsed)", "lg:w-(--sidebar-w)", "bg-carbon", "border-r"]) {
      expect(aside.className, token).toContain(token);
    }
    expect(aside.className).toContain("border-(--sidebar-border)");
    expect(aside.className).not.toMatch(/\bdark:/);
  });

  test("tres enlaces con icono y texto, 44 px, solo rutas del panel", () => {
    nav.pathname = "/status"; // ninguno activo: todos con el hover de los inactivos
    sidebar(locale);
    const links = within(screen.getByRole("navigation", { name: m.label })).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/manager", "/manager/work-orders", "/manager/customers"]);
    expect(links.map((l) => l.getAttribute("title"))).toEqual([m.dashboard, m.workOrders, m.customers]);
    for (const link of links) {
      expect(link.className).toContain("touch-target");
      expect(link.className).toContain("h-11");
      expect(link.className).toContain("hover:bg-hielo/10");
      expect(link.querySelector("svg[aria-hidden='true']")).toBeTruthy();
      expect(link.getAttribute("aria-label")).toBeTruthy();
    }
  });

  test("activo: aria-current, fondo cian-claro y texto carbon; los demás no", () => {
    nav.pathname = "/manager/work-orders/abc";
    sidebar(locale);
    const links = within(screen.getByRole("navigation", { name: m.label })).getAllByRole("link");
    const [dashboard, orders, customers] = links as [HTMLElement, HTMLElement, HTMLElement];
    expect(orders.getAttribute("aria-current")).toBe("page");
    expect(orders.className).toContain("bg-cian-claro");
    expect(orders.className).toContain("text-carbon");
    for (const other of [dashboard, customers]) {
      expect(other.getAttribute("aria-current")).toBeNull();
      expect(other.className).not.toContain("bg-cian-claro");
    }
  });

  test("el texto se oculta en tablet (solo lectores) y se ve desde 1024 px", () => {
    sidebar(locale);
    const label = screen.getByText(m.customers, { selector: "span" });
    expect(label.className).toContain("md:sr-only");
    expect(label.className).toContain("lg:not-sr-only");
  });

  test("arriba: logo B de 168 px y empresa en hielo/80; icono D en tablet", () => {
    sidebar(locale);
    const aside = screen.getByRole("complementary");
    const imgs = Array.from(aside.querySelectorAll("img"));
    const logo = imgs.find((i) => i.getAttribute("src")!.includes("Aeris_logo_B_horizontal_oscuro"))!;
    expect(logo.getAttribute("width")).toBe("168");
    expect(logo.getAttribute("alt")).toBe(catalogs[locale].Login.logoLabel);
    const icon = imgs.find((i) => i.getAttribute("src")!.includes("Aeris_icono_D_oscuro"))!;
    expect(icon.getAttribute("width")).toBe("32");
    expect(icon.getAttribute("alt")).toBe("");
    // El menú es oscuro en los dos temas: no se usan ni el logo A ni el icono C.
    expect(imgs.some((i) => /Aeris_logo_A|Aeris_icono_C/.test(i.getAttribute("src")!))).toBe(false);
    const company = within(aside).getByText("Climas Norte");
    expect(company.className).toContain("text-hielo/80");
    expect(company.className).toContain("lg:block");
  });

  test("el logo (plegado y desplegado) es un solo enlace a /manager, con nombre del catálogo y 44 px", () => {
    sidebar(locale);
    const aside = screen.getByRole("complementary");
    // El nombre es exactamente el del catálogo: no se le suma el alt de la imagen.
    const home = within(aside).getByRole("link", { name: catalogs[locale].Shell.logoLink.manager });
    expect(home.getAttribute("href")).toBe("/manager");
    expect(home.getAttribute("aria-label")).toBe(catalogs[locale].Shell.logoLink.manager);
    expect(home.className).toContain("touch-target");
    // Sobre carbon, el foco del tema claro no llega a 3:1.
    expect(home.className).toContain("focus-visible:outline-cian-claro");
    expect(home.querySelectorAll("img")).toHaveLength(2);
    expect(aside.querySelectorAll("img")).toHaveLength(2);
    // La empresa queda fuera del enlace.
    expect(home.contains(within(aside).getByText("Climas Norte"))).toBe(false);
  });

  test("con doble rol, el logo del panel sigue llevando al panel", () => {
    sidebar(locale, { extra: true });
    const home = screen.getByRole("link", { name: catalogs[locale].Shell.logoLink.manager });
    expect(home.getAttribute("href")).toBe("/manager");
  });

  test("abajo: el menú de usuario", () => {
    sidebar(locale);
    expect(within(screen.getByRole("complementary")).getByRole("button", { name: "MENU-USUARIO" })).toBeTruthy();
  });

  test("contador en «Órdenes de trabajo»: pastilla estado-aviso de 12 px con nombre accesible", () => {
    sidebar(locale, { pending: 3 });
    const link = screen.getByRole("link", { name: new RegExp(m.workOrders) });
    const badge = within(link).getByText("3");
    for (const token of ["bg-estado-aviso-fondo", "text-estado-aviso", "text-label"]) {
      expect(badge.className, token).toContain(token);
    }
    expect(link.getAttribute("aria-label")).toBe(locale === "es"
      ? `${m.workOrders}, 3 pendientes de aprobación`
      : `${m.workOrders}, 3 pending approval`);
  });

  test("sin contador con null o 0; «99+» desde 100", () => {
    for (const pending of [null, 0]) {
      const view = sidebar(locale, { pending });
      expect(within(screen.getByRole("navigation", { name: m.label })).queryByText("0")).toBeNull();
      expect(screen.getByRole("link", { name: m.workOrders }).querySelector("[data-pending]")).toBeNull();
      view.unmount();
    }
    sidebar(locale, { pending: 250 });
    expect(screen.getByText("99+")).toBeTruthy();
  });

  test("«Mis OT» (doble rol) va al final, separado por una línea de 1 px", () => {
    sidebar(locale, { extra: true });
    const links = within(screen.getByRole("navigation", { name: m.label })).getAllByRole("link");
    expect(links).toHaveLength(4);
    const mine = links[3]!;
    expect(mine.getAttribute("href")).toBe("/technician");
    expect(mine.getAttribute("title")).toBe(m.myWorkOrders);
    const separated = mine.closest("li")!;
    expect(separated.className).toContain("border-t");
    expect(separated.className).toContain("border-hielo/10");
    // Las tres secciones del panel no llevan línea.
    for (const link of links.slice(0, 3)) expect(link.closest("li")!.className).not.toContain("border-t");
  });

  test("sin rol de técnico no hay «Mis OT» ni línea", () => {
    sidebar(locale);
    expect(screen.queryByRole("link", { name: catalogs[locale].Manager.nav.myWorkOrders })).toBeNull();
    expect(screen.getByRole("complementary").querySelector("li.border-t")).toBeNull();
  });
});

describe.each([["es"], ["en"]] as const)("ManagerBottomBar (%s)", (locale) => {
  const m = catalogs[locale].Manager.nav;

  test("barra inferior de 56 px solo bajo 768 px, con safe-area abajo, a izquierda y a derecha", () => {
    renderIntl(<ManagerBottomBar items={MANAGER_NAV} extraItems={[]} pending={null} />, locale);
    const bar = screen.getByRole("navigation", { name: m.label });
    for (const token of [
      "fixed",
      "bottom-0",
      "md:hidden",
      "bg-carbon",
      "pb-[env(safe-area-inset-bottom)]",
      "pl-[env(safe-area-inset-left)]",
      "pr-[env(safe-area-inset-right)]",
    ]) {
      expect(bar.className, token).toContain(token);
    }
    expect(bar.querySelector("ul")!.className).toContain("h-14");
  });

  test("mismas secciones, icono + etiqueta, 44 px, activo cian-claro y contador", () => {
    nav.pathname = "/manager/customers";
    renderIntl(<ManagerBottomBar items={MANAGER_NAV} extraItems={[]} pending={5} />, locale);
    const links = within(screen.getByRole("navigation", { name: m.label })).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/manager", "/manager/work-orders", "/manager/customers"]);
    for (const link of links) {
      expect(link.className).toContain("touch-target");
      expect(link.querySelector("svg[aria-hidden='true']")).toBeTruthy();
    }
    expect(links[2]!.getAttribute("aria-current")).toBe("page");
    expect(links[2]!.className).toContain("bg-cian-claro");
    expect(within(links[1]!).getByText("5")).toBeTruthy();
  });

  test("«Mis OT» va el último y sin línea separadora", () => {
    renderIntl(<ManagerBottomBar items={MANAGER_NAV} extraItems={[TECHNICIAN_NAV_ITEM]} pending={null} />, locale);
    const links = within(screen.getByRole("navigation", { name: m.label })).getAllByRole("link");
    expect(links).toHaveLength(4);
    expect(links[3]!.getAttribute("href")).toBe("/technician");
    expect(screen.getByRole("navigation", { name: m.label }).querySelector("[class*='border-t']:not(nav)")).toBeNull();
  });
});

describe("ManagerShell", () => {
  test("cabecera móvil (solo bajo 768), menú lateral, barra inferior y contenido con margen", () => {
    const { container } = renderIntl(
      <ManagerShell
        tenantName="Climas Norte"
        roles={["manager"]}
        pending={2}
        headerMenu={<button type="button">MENU-CABECERA</button>}
        sidebarMenu={menu}
      >
        <p>CONTENIDO</p>
      </ManagerShell>,
    );
    const header = screen.getByRole("banner");
    expect(header.closest("div.md\\:hidden")).toBeTruthy();
    expect(within(header).getByRole("button", { name: "MENU-CABECERA" })).toBeTruthy();
    expect(screen.getByRole("complementary")).toBeTruthy();
    expect(screen.getAllByRole("navigation")).toHaveLength(2);
    const content = screen.getByText("CONTENIDO").parentElement!;
    for (const token of ["md:pl-(--sidebar-w-collapsed)", "lg:pl-(--sidebar-w)", "pb-[calc(3.5rem+env(safe-area-inset-bottom))]", "md:pb-0"]) {
      expect(content.className, token).toContain(token);
    }
    expect(container.innerHTML).not.toMatch(/orange|naranja|F97316/i);
  });

  test("en la cabecera móvil del panel no hay enlace «Panel» aunque tenga los dos roles", () => {
    renderIntl(
      <ManagerShell tenantName="Climas Norte" roles={["manager", "technician"]} pending={null} headerMenu={menu} sidebarMenu={menu}>
        <p>x</p>
      </ManagerShell>,
    );
    // El único enlace es el del logo, hacia el propio panel.
    const links = within(screen.getByRole("banner")).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/manager"]);
    expect(links[0]!.getAttribute("aria-label")).toBe(catalogs.es.Shell.logoLink.manager);
  });
});

describe("estructura de las rutas", () => {
  test("el layout del panel usa ManagerShell y el contador; ya no AreaBar", () => {
    const layout = read("src/app/(app)/manager/layout.tsx");
    expect(layout).toContain("ManagerShell");
    expect(layout).toContain("getPendingApprovalCount");
    expect(layout).not.toContain("AreaBar");
  });

  test("AreaBar ya no existe", () => {
    expect(() => readFileSync(path.resolve(root, "src/components/AreaBar.tsx"))).toThrow();
  });

  test("el borde #334155 se declara una sola vez, en @aeris/tokens, y no en globals.css ni en los componentes", () => {
    expect(read("../../packages/tokens/tokens.css")).toMatch(/--sidebar-border:\s*#334155/);
    expect(read("src/app/globals.css")).not.toMatch(/--sidebar-border\s*:/);
    for (const file of ["ManagerSidebar.tsx", "ManagerBottomBar.tsx", "ManagerShell.tsx"]) {
      expect(read(`src/components/manager/${file}`)).not.toMatch(/#[0-9a-f]{6}/i);
    }
  });

  test("el foco dentro del menú usa cian-claro (el del tema claro no llega a 3:1 sobre carbon)", () => {
    expect(read("src/components/manager/ManagerSidebar.tsx")).toContain("focus-visible:outline-cian-claro");
    expect(read("src/components/manager/ManagerBottomBar.tsx")).toContain("focus-visible:outline-cian-claro");
  });
});

describe("safe-area con viewport-fit=cover", () => {
  test("el layout raíz declara viewport-fit=cover", () => {
    expect(read("src/app/layout.tsx")).toMatch(/viewportFit:\s*"cover"/);
  });

  test("login: padding en los cuatro lados con env()", () => {
    const login = read("src/app/login/page.tsx");
    expect(login).toContain("safe-area-inset-top");
    expect(login).toContain("safe-area-inset-bottom");
    expect(login).toContain("safe-area-inset-left");
    expect(login).toContain("safe-area-inset-right");
  });

  test("pantallas sueltas con contenido pegado arriba (sin cabecera): también respetan el notch", () => {
    for (const file of ["src/app/not-found.tsx", "src/app/error.tsx", "src/app/status/page.tsx", "src/app/design/page.tsx"]) {
      expect(read(file), file).toContain("safe-area-inset-top");
    }
  });

  test("cabeceras móviles: padding superior, izquierdo y derecho", () => {
    const header = read("src/components/TechnicianHeader.tsx");
    for (const side of ["top", "left", "right"]) expect(header).toContain(`safe-area-inset-${side}`);
  });
});

describe("catálogos del menú", () => {
  test("Manager.nav con las mismas claves en es y en; «Dashboard» en ambos", () => {
    expect(Object.keys(catalogs.es.Manager.nav).sort()).toEqual(Object.keys(catalogs.en.Manager.nav).sort());
    expect(catalogs.es.Manager.nav.dashboard).toBe("Dashboard");
    expect(catalogs.en.Manager.nav.dashboard).toBe("Dashboard");
  });

  test("en.json: Manager.* ya no está en español", () => {
    expect(catalogs.en.Manager.dashboard.figures.open).toBe("Open work orders");
    // Ningún texto del dashboard se ha quedado sin traducir.
    const leaves = (node: object, prefix = ""): [string, string][] =>
      Object.entries(node).flatMap(([key, value]) =>
        typeof value === "string" ? [[`${prefix}${key}`, value]] : leaves(value as object, `${prefix}${key}.`),
      );
    const spanish = new Map(leaves(catalogs.es.Manager.dashboard));
    const english = leaves(catalogs.en.Manager.dashboard);
    expect(english.length).toBeGreaterThan(0);
    for (const [key, value] of english) expect(value, key).not.toBe(spanish.get(key));
    const values = JSON.stringify(catalogs.en.Manager);
    expect(values).not.toMatch(/Consulta|Clientes|Panel|Hola|instalaciones|equipos\b|Técnico|Atrasad|Planificación|\bOT\b/);
  });
});
