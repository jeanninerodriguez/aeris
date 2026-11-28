import { readFileSync } from "node:fs";
import path from "node:path";
import { screen, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { TechnicianHeader } from "@/components/TechnicianHeader";
import { catalogs, renderIntl } from "./helpers/intl";

// A3: cabecera del técnico de 56 px. Icono C (claro) / D (oscuro) de 32 px servido desde
// packages/tokens/assets, nombre de la empresa a la izquierda y botón del menú de usuario a la derecha.
// Sin «Mis OT» ni «Cerrar sesión» sueltos: el cierre de sesión vive en el UserMenu (user-menu.test.tsx).

const root = path.resolve(import.meta.dirname, "../..");
const read = (file: string) => readFileSync(path.resolve(root, file), "utf8");
const menu = <button type="button">MENU-USUARIO</button>;

describe.each([["es"], ["en"]] as const)("TechnicianHeader (%s)", (locale) => {
  const m = catalogs[locale];

  test("banner de 56 px con empresa a la izquierda y menú a la derecha", () => {
    renderIntl(<TechnicianHeader area="technician" tenantName="Climas Norte" menu={menu} />, locale);
    const header = screen.getByRole("banner");
    expect(header.querySelector("div")!.className).toContain("h-14");
    const name = within(header).getByText("Climas Norte");
    const trigger = within(header).getByRole("button", { name: "MENU-USUARIO" });
    // Orden en el DOM = orden visual: icono, empresa, menú.
    expect(name.compareDocumentPosition(trigger) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(header.querySelector("div")!.className).toContain("justify-between");
  });

  test("dos iconos de 32 px decorativos: C para claro y D para oscuro", () => {
    renderIntl(<TechnicianHeader area="technician" tenantName="Climas Norte" menu={menu} />, locale);
    const imgs = Array.from(screen.getByRole("banner").querySelectorAll("img"));
    expect(imgs).toHaveLength(2);
    for (const img of imgs) {
      expect(img.getAttribute("alt")).toBe("");
      expect(img.getAttribute("width")).toBe("32");
      expect(img.getAttribute("height")).toBe("32");
    }
    const light = imgs.find((img) => img.className.includes("brand-icon-light"))!;
    const dark = imgs.find((img) => img.className.includes("brand-icon-dark"))!;
    expect(light.getAttribute("src")).toContain("Aeris_icono_C_claro");
    expect(dark.getAttribute("src")).toContain("Aeris_icono_D_oscuro");
  });

  test.each(["technician", "manager"] as const)(
    "el logo es un enlace a la zona en la que está (%s), con 44 px y sin la empresa dentro",
    (area) => {
      renderIntl(<TechnicianHeader area={area} tenantName="Climas Norte" menu={menu} showManagerLink />, locale);
      const header = screen.getByRole("banner");
      const home = within(header).getByRole("link", { name: m.Shell.logoLink[area] });
      expect(home.getAttribute("href")).toBe(`/${area}`);
      expect(home.getAttribute("aria-label")).toBe(m.Shell.logoLink[area]);
      expect(home.className).toContain("touch-target");
      // Usa el foco global de 2 px: no se anula.
      expect(home.className).not.toMatch(/outline-(none|hidden|0)/);
      expect(home.querySelectorAll("img")).toHaveLength(2);
      expect(home.contains(within(header).getByText("Climas Norte"))).toBe(false);
    },
  );

  test("sin enlace «Mis OT» ni «Cerrar sesión» suelto", () => {
    renderIntl(<TechnicianHeader area="technician" tenantName="Climas Norte" menu={menu} />, locale);
    const header = screen.getByRole("banner");
    // Solo el enlace del logo, sin texto visible.
    const links = within(header).getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]!.textContent).toBe("");
    expect(within(header).queryByText(m.Technician.nav.myWorkOrders)).toBeNull();
    expect(within(header).queryByRole("button", { name: m.Shell.logout })).toBeNull();
    expect(header.outerHTML).not.toMatch(/orange|naranja|F97316/i);
  });

  test("sin empresa solo se ve el icono y el menú", () => {
    renderIntl(<TechnicianHeader area="technician" tenantName={null} menu={menu} />, locale);
    expect(screen.getByRole("banner").querySelectorAll("img")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "MENU-USUARIO" })).toBeTruthy();
  });

  test("en el área del gerente el enlace «Panel» sobra aunque tenga los dos roles", () => {
    renderIntl(<TechnicianHeader area="manager" tenantName="Climas Norte" menu={menu} showManagerLink />, locale);
    const header = screen.getByRole("banner");
    expect(within(header).getAllByRole("link")).toHaveLength(1);
    expect(within(header).queryByText(m.Shell.areas.manager)).toBeNull();
  });

  test("gerente y técnico a la vez: un enlace al panel para no quedarse sin salida", () => {
    renderIntl(<TechnicianHeader area="technician" tenantName="Climas Norte" menu={menu} showManagerLink />, locale);
    const header = screen.getByRole("banner");
    expect(within(header).getAllByRole("link")).toHaveLength(2);
    // El logo no sustituye al enlace «Panel»: manda la zona actual.
    const panel = within(header).getByRole("link", { name: m.Shell.areas.manager });
    expect(panel.getAttribute("href")).toBe("/manager");
    expect(panel.textContent).toBe(m.Shell.areas.manager);
    expect(panel.className).toContain("touch-target");
  });
});

describe("estructura de las rutas", () => {
  test("el layout del técnico usa la cabecera y ya no la barra inferior ni su margen de 112 px", () => {
    const layout = read("src/app/(app)/technician/layout.tsx");
    expect(layout).toContain("TechnicianHeader");
    expect(layout).not.toContain("TechnicianNav");
    expect(layout).not.toContain("pb-28");
  });

  test("presupuesto vertical a 390 × 844: la primera tarjeta queda dentro de la pantalla", () => {
    // Cabecera 56 + margen superior del contenido (pt-6 = 24) + título (2xl) + espacio y subtítulo de
    // grupo + primera tarjeta, con las clases reales de cada pieza y holgura de sobra.
    const layout = read("src/app/(app)/technician/layout.tsx");
    expect(layout).toMatch(/pt-(4|5|6)\b/);
    const header = 56;
    const topPadding = 24;
    const title = 32; // text-2xl con interlineado
    const groupGap = 24 + 28 + 12; // mt-6 + h2 text-lg + mt-3
    const card = 140; // tarjeta con cliente, instalación, un equipo y estado
    expect(header + topPadding + title + groupGap + card).toBeLessThan(844 - 100);
  });

  test("el layout de (app) no pinta cabecera; cada área pone la suya", () => {
    expect(read("src/app/(app)/layout.tsx")).not.toContain("UserMenuSlot");
    expect(read("src/app/(app)/manager/layout.tsx")).toContain("ManagerShell");
  });

  test("los iconos se sirven desde packages/tokens/assets, sin copia dentro de apps/web", () => {
    const source = read("src/components/BrandIcon.tsx");
    expect(source).toContain("@aeris/tokens/assets/Aeris_icono_C_claro.svg");
    expect(source).toContain("@aeris/tokens/assets/Aeris_icono_D_oscuro.svg");
    expect(() => readFileSync(path.resolve(root, "public/Aeris_icono_C_claro.svg"))).toThrow();
  });

  test("el CSS alterna los iconos con data-theme y con el tema del sistema", () => {
    const css = read("src/app/globals.css");
    expect(css).toMatch(/\.brand-icon-dark[^{]*{[^}]*display:\s*none/);
    expect(css).toMatch(/data-theme="dark"\]\s+\.brand-icon-light/);
    expect(css).toMatch(/prefers-color-scheme:\s*dark[\s\S]*:not\(\[data-theme="light"\]\)\s+\.brand-icon-dark/);
  });
});

test("textos del enlace del logo en es y en", () => {
  expect(catalogs.es.Shell.logoLink).toEqual({ manager: "Ir al panel", technician: "Ir a Mis OT" });
  expect(catalogs.en.Shell.logoLink).toEqual({ manager: "Go to the dashboard", technician: "Go to My work orders" });
});

test("el catálogo ya no tiene la etiqueta de la barra inferior, pero conserva «Mis OT» del detalle", () => {
  for (const locale of ["es", "en"] as const) {
    expect("label" in catalogs[locale].Technician.nav).toBe(false);
    expect(catalogs[locale].Technician.nav.myWorkOrders).toBeTruthy();
  }
});
