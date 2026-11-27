import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { MeResponse, TechnicianOut } from "@aeris/api-client/model";
import { server } from "./server";
import { catalogs, renderIntl } from "./helpers/intl";
import { NUMBERED_ID, WO_ID, WO_NUMBER, makeDetail, makeItem, makeSession } from "./helpers/fixtures";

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
  // El detalle incluye el formulario de asignar (parte 2), que usa el router.
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));
// El panel usa getTranslations (servidor): se resuelve con el catálogo real.
vi.mock("next-intl/server", async () => {
  const es = (await import("../../messages/es.json")).default as Record<string, unknown>;
  return {
    getTranslations: async (namespace: string) => (key: string) =>
      `${namespace}.${key}`
        .split(".")
        .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], es),
  };
});

import ManagerLayout from "@/app/(app)/manager/layout";
import { ManagerShell } from "@/components/manager/ManagerShell";
import ManagerHome from "@/app/(app)/manager/page";
import ManagerWorkOrderPage from "@/app/(app)/manager/work-orders/[id]/page";
import ManagerWorkOrdersPage from "@/app/(app)/manager/work-orders/page";
import { resolveTechnician } from "@/lib/manager-work-orders";

const es = catalogs.es;
const API = "http://api.test/api/v1";
const ANA: TechnicianOut = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", name: "Ana Técnica" };
const GONE_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

beforeEach(() => {
  vi.stubEnv("API_URL", "http://api.test");
});

type ListCall = { status: string | null; limit: string | null; offset: string | null };

function mockApi(options: {
  items?: ReturnType<typeof makeItem>[];
  total?: number;
  technicians?: TechnicianOut[];
  techniciansStatus?: number;
}) {
  const calls: ListCall[] = [];
  const items = options.items ?? [];
  server.use(
    http.get(`${API}/work-orders`, ({ request }) => {
      const url = new URL(request.url);
      calls.push({
        status: url.searchParams.get("status"),
        limit: url.searchParams.get("limit"),
        offset: url.searchParams.get("offset"),
      });
      return HttpResponse.json({ items, limit: 50, offset: 0, total: options.total ?? items.length });
    }),
    http.get(`${API}/technicians`, () =>
      options.techniciansStatus
        ? HttpResponse.json({}, { status: options.techniciansStatus })
        : HttpResponse.json(options.technicians ?? [ANA]),
    ),
  );
  return calls;
}

async function renderList(searchParams: { page?: string; status?: string } = {}) {
  const element = await ManagerWorkOrdersPage({ searchParams: Promise.resolve(searchParams) });
  return renderIntl(element);
}

function meReturns(roles: MeResponse["roles"]) {
  server.use(http.get(`${API}/auth/me`, () => HttpResponse.json(makeSession(roles))));
}

describe("resolveTechnician", () => {
  test("sin id → none; id que no está en la lista → unavailable; en la lista → found", () => {
    expect(resolveTechnician(null, [ANA])).toEqual({ kind: "none" });
    expect(resolveTechnician(GONE_ID, [ANA])).toEqual({ kind: "unavailable" });
    expect(resolveTechnician(ANA.id, [ANA])).toEqual({ kind: "found", name: "Ana Técnica" });
  });
});

describe("listado de OT del gerente", () => {
  test("cada tarjeta muestra cliente, estado, técnico y fecha, y enlaza al detalle", async () => {
    mockApi({
      items: [
        makeItem({
          id: "wo-1",
          status: "assigned",
          customer_name: "Hotel Mar",
          assigned_technician_id: ANA.id,
          scheduled_date: "2026-07-14",
        }),
      ],
    });
    await renderList();
    const link = screen.getByRole("link", { name: /Hotel Mar/ });
    expect(link.getAttribute("href")).toBe("/manager/work-orders/wo-1");
    expect(within(link).getByText(es.WorkOrders.status.assigned)).toBeTruthy();
    expect(within(link).getByText(/Ana Técnica/)).toBeTruthy();
    const date = within(link).getByText("14/07/2026");
    expect(date.className).toContain("tabular-nums");
  });

  test("el número de OT va arriba de la tarjeta: 14 px, ink-muted y cifras tabulares", async () => {
    mockApi({ items: [makeItem({ id: NUMBERED_ID, customer_name: "Hotel Mar" })] });
    await renderList();
    const link = screen.getByRole("link", { name: /Hotel Mar/ });
    const number = within(link).getByText(`OT ${WO_NUMBER}`);
    expect(link.firstElementChild).toBe(number);
    for (const token of ["text-body-sm", "text-ink-muted", "tabular-nums"]) {
      expect(number.classList.contains(token), token).toBe(true);
    }
  });

  test("dos OT del mismo cliente se distinguen por su número", async () => {
    mockApi({
      items: [
        makeItem({ id: NUMBERED_ID }),
        makeItem({ id: "0a1b2c3d-0000-4000-8000-000000000000" }),
      ],
    });
    await renderList();
    expect(screen.getByRole("link", { name: new RegExp(`OT ${WO_NUMBER}`) })).toBeTruthy();
    expect(screen.getByRole("link", { name: /OT 0A1B2C3D/ })).toBeTruthy();
  });

  test("en inglés la tarjeta dice «WO»", async () => {
    mockApi({ items: [makeItem({ id: NUMBERED_ID })] });
    renderIntl(await ManagerWorkOrdersPage({ searchParams: Promise.resolve({}) }), "en");
    expect(screen.getByText(`WO ${WO_NUMBER}`)).toBeTruthy();
  });

  test("técnico que no está en /technicians (desactivado) → «Técnico no disponible»", async () => {
    mockApi({ items: [makeItem({ id: "wo-1", assigned_technician_id: GONE_ID })] });
    await renderList();
    expect(screen.getByText(/Técnico no disponible/)).toBeTruthy();
    expect(screen.queryByText(/Sin asignar/)).toBeNull();
  });

  test("sin técnico → «Sin asignar»", async () => {
    mockApi({ items: [makeItem({ id: "wo-1", status: "pending", assigned_technician_id: null })] });
    await renderList();
    expect(screen.getByText(/Sin asignar/)).toBeTruthy();
    expect(screen.queryByText(/Técnico no disponible/)).toBeNull();
  });

  test("sin OT → mensaje de vacío", async () => {
    mockApi({ items: [] });
    await renderList();
    expect(screen.getByText(es.WorkOrders.manager.empty)).toBeTruthy();
  });

  test("filtro por estado: llega a la API y el enlace activo lo marca", async () => {
    const calls = mockApi({ items: [makeItem()] });
    await renderList({ status: "assigned" });
    expect(calls).toEqual([{ status: "assigned", limit: "50", offset: "0" }]);
    const active = screen.getByRole("link", { name: es.WorkOrders.status.assigned, current: "page" });
    expect(active.getAttribute("href")).toBe("/manager/work-orders?status=assigned");
    expect(screen.getByRole("link", { name: es.WorkOrders.manager.filterAll }).getAttribute("href")).toBe(
      "/manager/work-orders",
    );
    expect(
      screen.getByRole("link", { name: es.WorkOrders.status.completed }).getAttribute("href"),
    ).toBe("/manager/work-orders?status=completed");
  });

  test("hay un enlace de filtro por cada estado del contrato, más «Todas»", async () => {
    mockApi({ items: [makeItem()] });
    await renderList();
    const links = within(screen.getByRole("navigation", { name: es.WorkOrders.manager.filterLabel })).getAllByRole(
      "link",
    );
    expect(links).toHaveLength(Object.keys(es.WorkOrders.status).length + 1);
  });

  test("?status= desconocido se ignora y no llega a la API", async () => {
    const calls = mockApi({ items: [makeItem()] });
    await renderList({ status: "zzz" });
    expect(calls).toEqual([{ status: null, limit: "50", offset: "0" }]);
    expect(
      screen.getByRole("link", { name: es.WorkOrders.manager.filterAll, current: "page" }),
    ).toBeTruthy();
  });

  test("?page= basura (texto, 0, negativo, vacío) es la página 1: offset 0 y limit 50", async () => {
    for (const page of ["abc", "0", "-3", ""]) {
      const calls = mockApi({ items: [makeItem()] });
      await renderList({ page });
      expect(calls).toEqual([{ status: null, limit: "50", offset: "0" }]);
    }
  });

  test("la paginación conserva el filtro de estado", async () => {
    mockApi({ items: [makeItem()], total: 120 });
    await renderList({ status: "assigned", page: "2" });
    const pager = screen.getByRole("navigation", { name: es.Pagination.label });
    expect(within(pager).getByRole("link", { name: es.Pagination.previous }).getAttribute("href")).toBe(
      "/manager/work-orders?status=assigned",
    );
    expect(within(pager).getByRole("link", { name: es.Pagination.next }).getAttribute("href")).toBe(
      "/manager/work-orders?status=assigned&page=3",
    );
  });

  test("una página pasada de la última lleva a la última, conservando el filtro", async () => {
    mockApi({ items: [], total: 120 });
    await expect(renderList({ status: "assigned", page: "9" })).rejects.toThrow(
      "REDIRECT:/manager/work-orders?status=assigned&page=3",
    );
  });

  test("si /technicians falla, la página lanza (error habitual) y no inventa «no disponible»", async () => {
    mockApi({ items: [makeItem({ assigned_technician_id: ANA.id })], techniciansStatus: 500 });
    await expect(renderList()).rejects.toThrow("api_error_500");
  });
});

describe("detalle de OT del gerente", () => {
  // La página lee la sesión (GET /auth/me) para calcular si puede aprobar o pedir subsanación.
  beforeEach(() => {
    meReturns(["manager"]);
    // S6-4b: el detalle también lee las fotos; por defecto, ninguna.
    server.use(http.get(`${API}/work-orders/:id/photos`, () => HttpResponse.json([])));
  });

  async function renderDetail(id = WO_ID) {
    const element = await ManagerWorkOrderPage({ params: Promise.resolve({ id }) });
    return renderIntl(element);
  }

  function mockDetail(over: Parameters<typeof makeDetail>[0], technicians: TechnicianOut[] = [ANA]) {
    server.use(
      http.get(`${API}/work-orders/${WO_ID}`, () => HttpResponse.json(makeDetail(over))),
      http.get(`${API}/technicians`, () => HttpResponse.json(technicians)),
    );
  }

  test("muestra datos de la OT, cliente, instalación, equipos y técnico", async () => {
    mockDetail({ customer_name: "Hotel Mar", assigned_technician_id: ANA.id, status: "assigned" });
    await renderDetail();
    expect(screen.getAllByText("Hotel Mar").length).toBeGreaterThan(0);
    expect(screen.getByText("Hotel Mar Centro")).toBeTruthy();
    expect(screen.getByText(/Calle Mayor 1/)).toBeTruthy();
    expect(screen.getByText("Revisión anual")).toBeTruthy();
    expect(screen.getByText(/Daikin/)).toBeTruthy();
    // Sale en la ficha y como opción del selector de asignar.
    expect(screen.getAllByText("Ana Técnica").length).toBeGreaterThan(0);
    expect(screen.getByText(es.WorkOrders.status.assigned)).toBeTruthy();
  });

  test("el número de OT sale una vez, bajo el título y fuera del h1", async () => {
    server.use(
      http.get(`${API}/work-orders/${NUMBERED_ID}`, () =>
        HttpResponse.json(makeDetail({ id: NUMBERED_ID, customer_name: "Hotel Mar" })),
      ),
      http.get(`${API}/technicians`, () => HttpResponse.json([ANA])),
    );
    await renderDetail(NUMBERED_ID);
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.textContent).toBe("Hotel Mar");
    const numbers = screen.getAllByText(`OT ${WO_NUMBER}`);
    expect(numbers).toHaveLength(1);
    expect(heading.compareDocumentPosition(numbers[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const status = screen.getByText(es.WorkOrders.status.assigned);
    expect(numbers[0]!.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test("técnico desactivado → «Técnico no disponible»; sin técnico → «Sin asignar»", async () => {
    mockDetail({ assigned_technician_id: GONE_ID });
    const first = await renderDetail();
    // En la ficha y como aviso del formulario de reasignar.
    expect(screen.getAllByText("Técnico no disponible").length).toBeGreaterThan(0);
    first.unmount();

    mockDetail({ assigned_technician_id: null, status: "pending" });
    await renderDetail();
    expect(screen.getByText("Sin asignar")).toBeTruthy();
    expect(screen.queryByText("Técnico no disponible")).toBeNull();
  });

  test("solo lectura en los estados que no admiten asignar: sin botones, formularios ni acciones", async () => {
    mockDetail({ status: "in_progress", assigned_technician_id: ANA.id });
    const { container } = await renderDetail();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(container.querySelector("form, input, select, textarea")).toBeNull();
    expect(screen.queryByText(/iniciar|asignar|aprobar|subsanar|nueva/i)).toBeNull();
    // El único enlace es el de volver al listado.
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute("href")).toBe("/manager/work-orders");
  });

  test("OT inexistente o de otra empresa (la API da 404) → la página 404 de la app, sin datos", async () => {
    server.use(
      http.get(`${API}/work-orders/${GONE_ID}`, () =>
        HttpResponse.json({ error: { code: "work_order_not_found" } }, { status: 404 }),
      ),
      http.get(`${API}/technicians`, () => HttpResponse.json([ANA])),
    );
    await expect(
      ManagerWorkOrderPage({ params: Promise.resolve({ id: GONE_ID }) }),
    ).rejects.toThrow("NOT_FOUND");
  });

  test("un id que no es UUID da 404 sin llegar a la API", async () => {
    let calls = 0;
    server.use(
      http.get(`${API}/work-orders/:id`, () => {
        calls += 1;
        return HttpResponse.json({}, { status: 404 });
      }),
      http.get(`${API}/technicians`, () => HttpResponse.json([ANA])),
    );
    await expect(ManagerWorkOrderPage({ params: Promise.resolve({ id: "abc" }) })).rejects.toThrow(
      "NOT_FOUND",
    );
    expect(calls).toBe(0);
  });

  test("si /technicians falla, la página lanza y no inventa «no disponible»", async () => {
    server.use(
      http.get(`${API}/work-orders/${WO_ID}`, () => HttpResponse.json(makeDetail())),
      http.get(`${API}/technicians`, () => HttpResponse.json({}, { status: 500 })),
    );
    await expect(ManagerWorkOrderPage({ params: Promise.resolve({ id: WO_ID }) })).rejects.toThrow(
      "api_error_500",
    );
  });
});

describe("acceso: solo gerente y administrador", () => {
  test("el técnico (solo técnico) recibe 404 en el layout del panel, como en clientes", async () => {
    meReturns(["technician"]);
    await expect(ManagerLayout({ children: null })).rejects.toThrow("NOT_FOUND");
  });

  test("gerente y administrador pasan el layout", async () => {
    for (const roles of [["manager"], ["admin"]] as MeResponse["roles"][]) {
      meReturns(roles);
      // A2: el layout del panel pinta el menú lateral (ManagerShell) con los hijos dentro.
      server.use(http.get(`${API}/work-orders`, () => HttpResponse.json({ items: [], total: 4, limit: 1, offset: 0 })));
      const layout = await ManagerLayout({ children: "contenido" });
      expect(layout.type).toBe(ManagerShell);
      expect(layout.props.children).toBe("contenido");
      expect(layout.props.roles).toEqual(roles);
      expect(layout.props.pending).toBe(4);
    }
  });

  test("el panel con el enlace «Órdenes de trabajo» da 404 al técnico", async () => {
    meReturns(["technician"]);
    await expect(ManagerHome()).rejects.toThrow("NOT_FOUND");
  });

  test("gerente y administrador ven el enlace «Órdenes de trabajo» en el panel", async () => {
    for (const roles of [["manager"], ["admin"]] as MeResponse["roles"][]) {
      meReturns(roles);
      const { unmount } = renderIntl(await ManagerHome());
      const link = screen.getByRole("link", { name: new RegExp(es.Manager.workOrders.title) });
      expect(link.getAttribute("href")).toBe("/manager/work-orders");
      unmount();
    }
  });
});
