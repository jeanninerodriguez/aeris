import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { CustomerOut, EquipmentOut, InstallationOut } from "@aeris/api-client/model";
import { server } from "./server";
import { catalogs, renderIntl } from "./helpers/intl";
import { makeItem } from "./helpers/fixtures";

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "aeris_session" ? { value: "tok-123" } : undefined),
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/manager/work-orders/new",
}));
vi.mock("next-intl/server", async () => {
  const es = (await import("../../messages/es.json")).default as Record<string, unknown>;
  return {
    getTranslations: async (namespace: string) => (key: string) =>
      `${namespace}.${key}`
        .split(".")
        .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], es),
  };
});

import NewWorkOrderPage from "@/app/(app)/manager/work-orders/new/page";
import ManagerWorkOrdersPage from "@/app/(app)/manager/work-orders/page";

const es = catalogs.es;
const API = "http://api.test/api/v1";
const C1 = "11111111-1111-4111-8111-111111111111";
const C2 = "11111111-1111-4111-8111-222222222222";
const C_GONE = "99999999-9999-4999-8999-999999999999";
const I1 = "33333333-3333-4333-8333-333333333333";
const I_OF_C2 = "44444444-4444-4444-8444-444444444444";
const EQ1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const STAMP = "2026-07-01T08:00:00Z";

function customer(id: string, name: string): CustomerOut {
  return {
    id,
    name,
    type: "company",
    tax_id: null,
    contact_name: null,
    contact_phone: null,
    contact_email: null,
    report_language: "es",
    created_at: STAMP,
    updated_at: STAMP,
  };
}
function installation(id: string, customerId: string, name: string): InstallationOut {
  return {
    id,
    customer_id: customerId,
    name,
    address_line: "Calle Mayor 1",
    building_use: "commercial",
    city: "Gijón",
    postal_code: null,
    province: null,
    contact_name: null,
    contact_phone: null,
    access_notes: null,
    contract_text: null,
    created_at: STAMP,
    updated_at: STAMP,
  };
}
function equipmentOut(id: string, installationId: string): EquipmentOut {
  return {
    id,
    installation_id: installationId,
    typology: "wall_split",
    brand: "Daikin",
    model: "FTXM",
    location: "Sala 1",
    serial_number: null,
    periodicity_months: 6,
    created_at: STAMP,
    updated_at: STAMP,
  };
}

const CUSTOMERS = [customer(C1, "Hotel Mar"), customer(C2, "Bar Sol")];
const INSTALLATIONS_OF_C1 = [installation(I1, C1, "Hotel Mar Centro")];

type Calls = string[];

function mockApi(
  options: {
    customers?: CustomerOut[];
    customersTotal?: number;
    installations?: InstallationOut[];
    equipment?: EquipmentOut[];
    customerStatus?: Record<string, number>;
  } = {},
) {
  const calls: Calls = [];
  const customers = options.customers ?? CUSTOMERS;
  server.use(
    http.get(`${API}/customers`, ({ request }) => {
      calls.push(`customers${new URL(request.url).search}`);
      return HttpResponse.json({
        items: customers,
        total: options.customersTotal ?? customers.length,
        limit: 100,
        offset: 0,
      });
    }),
    http.get(`${API}/customers/:id`, ({ params }) => {
      const id = String(params.id);
      calls.push(`customer:${id}`);
      const forced = options.customerStatus?.[id];
      if (forced) return HttpResponse.json({ error: { code: "x", message: "x" } }, { status: forced });
      const found = customers.find((c) => c.id === id);
      return found
        ? HttpResponse.json(found)
        : HttpResponse.json({ error: { code: "customer_not_found", message: "x" } }, { status: 404 });
    }),
    http.get(`${API}/installations`, ({ request }) => {
      const customerId = new URL(request.url).searchParams.get("customer_id");
      calls.push(`installations:${customerId}`);
      const items = (options.installations ?? INSTALLATIONS_OF_C1).filter((i) => i.customer_id === customerId);
      return HttpResponse.json({ items, total: items.length, limit: 100, offset: 0 });
    }),
    http.get(`${API}/equipment`, ({ request }) => {
      const installationId = new URL(request.url).searchParams.get("installation_id");
      calls.push(`equipment:${installationId}`);
      const items = (options.equipment ?? [equipmentOut(EQ1, I1)]).filter((e) => e.installation_id === installationId);
      return HttpResponse.json({ items, total: items.length, limit: 100, offset: 0 });
    }),
  );
  return calls;
}

beforeEach(() => {
  vi.stubEnv("API_URL", "http://api.test");
});

async function renderNew(searchParams: { customer?: string | string[]; installation?: string | string[] } = {}) {
  const element = await NewWorkOrderPage({ searchParams: Promise.resolve(searchParams) });
  return renderIntl(element);
}

const c = es.WorkOrders.create;

describe("Nueva OT: cascada cliente → instalación → equipos", () => {
  test("paso 1: elige cliente con un formulario GET que conserva la URL", async () => {
    mockApi();
    const { container } = await renderNew();
    const select = screen.getByLabelText(c.customerStep) as HTMLSelectElement;
    expect(select.name).toBe("customer");
    expect(Array.from(select.options).map((o) => o.value)).toEqual(["", C1, C2]);
    const form = container.querySelector("form")!;
    expect(form.getAttribute("method")?.toLowerCase()).toBe("get");
    expect(form.getAttribute("action")).toBe("/manager/work-orders/new");
    expect(screen.getByRole("button", { name: c.continue })).toBeTruthy();
    expect(screen.queryByRole("button", { name: c.submit })).toBeNull();
  });

  test("sin clientes: mensaje de vacío", async () => {
    mockApi({ customers: [] });
    await renderNew();
    expect(screen.getByText(c.noCustomers)).toBeTruthy();
  });

  test("más clientes de los que caben: avisa, no recorta en silencio", async () => {
    mockApi({ customersTotal: 250 });
    await renderNew();
    expect(screen.getByText(c.truncated)).toBeTruthy();
  });

  test("paso 2: con cliente válido ofrece sus instalaciones y un enlace para cambiar de cliente", async () => {
    const calls = mockApi();
    const { container } = await renderNew({ customer: C1 });
    expect(screen.getByText("Hotel Mar")).toBeTruthy();
    const select = screen.getByLabelText(c.installationStep) as HTMLSelectElement;
    expect(select.name).toBe("installation");
    expect(Array.from(select.options).map((o) => o.value)).toEqual(["", I1]);
    expect((container.querySelector('input[type="hidden"][name="customer"]') as HTMLInputElement).value).toBe(C1);
    expect(screen.getByRole("link", { name: c.changeCustomer }).getAttribute("href")).toBe("/manager/work-orders/new");
    expect(calls).not.toContain(`equipment:${I1}`);
  });

  test("cliente sin instalaciones: mensaje y sin formulario de OT", async () => {
    mockApi({ installations: [] });
    await renderNew({ customer: C1 });
    expect(screen.getByText(c.noInstallations)).toBeTruthy();
    expect(screen.queryByRole("button", { name: c.submit })).toBeNull();
  });

  test("paso 3: con cliente e instalación sale el formulario con los equipos de esa instalación", async () => {
    mockApi({ equipment: [equipmentOut(EQ1, I1), equipmentOut("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9", "55555555-5555-4555-8555-555555555555")] });
    await renderNew({ customer: C1, installation: I1 });
    expect(screen.getByRole("button", { name: c.submit })).toBeTruthy();
    expect(within(screen.getByRole("group", { name: c.fields.equipment })).getAllByRole("checkbox")).toHaveLength(1);
    expect(screen.getByRole("link", { name: c.changeInstallation }).getAttribute("href")).toBe(
      `/manager/work-orders/new?customer=${C1}`,
    );
  });

  test("instalación sin equipos: mensaje y sin formulario", async () => {
    mockApi({ equipment: [] });
    await renderNew({ customer: C1, installation: I1 });
    expect(screen.getByText(c.noEquipment)).toBeTruthy();
    expect(screen.queryByRole("button", { name: c.submit })).toBeNull();
  });

  test("?customer= que no es UUID: se ignora, vuelve al paso 1 y no se consulta ese cliente", async () => {
    for (const bad of ["abc", "", "../x", [C1, C2]]) {
      const calls = mockApi();
      await renderNew({ customer: bad, installation: I1 });
      expect(screen.getByLabelText(c.customerStep)).toBeTruthy();
      expect(calls.some((call) => call.startsWith("customer:") || call.startsWith("installations:"))).toBe(false);
      screen.getByRole("button", { name: c.continue });
      document.body.innerHTML = "";
    }
  });

  test("?customer= que la API da por inexistente u otra empresa (404): se ignora, sin error 500", async () => {
    mockApi();
    await renderNew({ customer: C_GONE });
    expect(screen.getByLabelText(c.customerStep)).toBeTruthy();
    expect(screen.queryByLabelText(c.installationStep)).toBeNull();
  });

  test("?installation= que no es UUID: se ignora y se queda en el paso del cliente", async () => {
    const calls = mockApi();
    await renderNew({ customer: C1, installation: "abc" });
    expect(screen.getByLabelText(c.installationStep)).toBeTruthy();
    expect(screen.queryByRole("button", { name: c.submit })).toBeNull();
    expect(calls.some((call) => call.startsWith("equipment:"))).toBe(false);
  });

  test("una instalación que no es de ese cliente se ignora y no se piden sus equipos", async () => {
    const calls = mockApi({
      installations: [...INSTALLATIONS_OF_C1, installation(I_OF_C2, C2, "Bar Sol Local")],
    });
    await renderNew({ customer: C1, installation: I_OF_C2 });
    expect(screen.getByLabelText(c.installationStep)).toBeTruthy();
    expect(screen.queryByRole("button", { name: c.submit })).toBeNull();
    expect(calls).not.toContain(`equipment:${I_OF_C2}`);
  });

  test("un fallo real de la API (500) no se disfraza de «ignorado»: la página falla", async () => {
    mockApi({ customerStatus: { [C1]: 500 } });
    await expect(renderNew({ customer: C1 })).rejects.toThrow("api_error_500");
  });
});

describe("Enlace «Nueva OT» en el listado", () => {
  test("el listado del gerente enlaza a /manager/work-orders/new", async () => {
    server.use(
      http.get(`${API}/work-orders`, () =>
        HttpResponse.json({ items: [makeItem()], limit: 50, offset: 0, total: 1 }),
      ),
      http.get(`${API}/technicians`, () => HttpResponse.json([])),
    );
    const element = await ManagerWorkOrdersPage({ searchParams: Promise.resolve({}) });
    renderIntl(element);
    expect(
      screen.getByRole("link", { name: es.WorkOrders.manager.newWorkOrder }).getAttribute("href"),
    ).toBe("/manager/work-orders/new");
  });
});
