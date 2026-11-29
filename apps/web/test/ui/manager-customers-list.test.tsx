import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { CustomerOut } from "@aeris/api-client/model";
import { server } from "./server";
import { catalogs, renderIntl } from "./helpers/intl";
import { CARD_LINK_CLASS } from "@/components/manager/card-styles";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: "tok-123" }) }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));
// La página usa getTranslations (servidor): aquí se resuelve con los catálogos reales.
const locale = vi.hoisted(() => ({ current: "es" as "es" | "en" }));
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  const { catalogs } = await import("./helpers/intl");
  return {
    getTranslations: async (namespace: "Customers" | "Common") =>
      createTranslator({ locale: locale.current, messages: catalogs[locale.current], namespace }),
  };
});

import CustomersPage from "@/app/(app)/manager/customers/page";

const customer: CustomerOut = {
  id: "c-1",
  type: "company",
  name: "Hotel Mar",
  tax_id: "B12345678",
  contact_name: "Persona de ejemplo",
  contact_phone: null,
  contact_email: "avisos@hotel.test",
  report_language: "es",
  created_at: "2026-07-01T08:00:00Z",
  updated_at: "2026-07-01T08:00:00Z",
};

beforeEach(() => {
  vi.stubEnv("API_URL", "http://api.test");
  server.use(
    http.get("http://api.test/api/v1/customers", () =>
      HttpResponse.json({ items: [customer], total: 1, limit: 50, offset: 0 }),
    ),
  );
});

describe("lista de clientes", () => {
  test.each(["es", "en"] as const)("tarjeta compartida con nombre, tipo, NIF y correo (%s)", async (current) => {
    locale.current = current;
    renderIntl(await CustomersPage({ searchParams: Promise.resolve({}) }), current);
    const link = screen.getByRole("link", { name: /Hotel Mar/ });
    expect(link.className).toBe(CARD_LINK_CLASS);
    expect(link.getAttribute("href")).toBe("/manager/customers/c-1");
    for (const text of ["Hotel Mar", catalogs[current].Customers.type.company, "B12345678", "avisos@hotel.test"]) {
      expect(within(link).getByText(text)).toBeTruthy();
    }
  });

  test("no hay «Volver al panel» ni ningún enlace a /manager", async () => {
    locale.current = "es";
    const { container } = renderIntl(await CustomersPage({ searchParams: Promise.resolve({}) }));
    expect(screen.queryByText("Volver al panel")).toBeNull();
    expect(container.querySelector('a[href="/manager"]')).toBeNull();
  });

  test.each(["es", "en"] as const)("«Nuevo cliente» es un botón «+» con nombre accesible (%s)", async (current) => {
    locale.current = current;
    renderIntl(await CustomersPage({ searchParams: Promise.resolve({}) }), current);
    const link = screen.getByRole("link", { name: catalogs[current].Customers.new });
    expect(link.getAttribute("href")).toBe("/manager/customers/new");
    expect(link.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
  });

  test("la sección Customers en inglés está en inglés", () => {
    expect(catalogs.en.Customers.title).toBe("Customers");
    expect(catalogs.en.Customers.new).toBe("New customer");
    expect(catalogs.en.Customers.type).toEqual({ company: "Company", individual: "Individual" });
  });
});
