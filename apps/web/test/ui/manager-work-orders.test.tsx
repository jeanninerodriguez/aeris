import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { MeResponse, TechnicianOut } from "@aeris/api-client/model";
import { server } from "./server";
import { catalogs, renderIntl } from "./helpers/intl";
import { NUMBERED_ID, WO_ID, WO_NUMBER, makeDetail, makeSession } from "./helpers/fixtures";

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
import ManagerLayout from "@/app/(app)/manager/layout";
import { ManagerShell } from "@/components/manager/ManagerShell";
import ManagerHome from "@/app/(app)/manager/page";
import ManagerWorkOrderPage from "@/app/(app)/manager/work-orders/[id]/page";
import { resolveTechnician } from "@/lib/manager-work-orders";

const es = catalogs.es;
const API = "http://api.test/api/v1";
const ANA: TechnicianOut = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", name: "Ana Técnica" };
const GONE_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

beforeEach(() => {
  vi.stubEnv("API_URL", "http://api.test");
});

function mockApi() {
  server.use(
    http.get(`${API}/work-orders`, () => HttpResponse.json({ items: [], limit: 50, offset: 0, total: 0 })),
    http.get(`${API}/technicians`, () => HttpResponse.json([ANA])),
  );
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

  test("el dashboard del panel da 404 al técnico", async () => {
    meReturns(["technician"]);
    // Sin manejadores de datos: si la página pidiera algo antes de comprobar el rol, fallaría.
    await expect(ManagerHome()).rejects.toThrow("NOT_FOUND");
  });

  test("gerente y administrador ven el dashboard, con acceso a las órdenes de trabajo", async () => {
    for (const roles of [["manager"], ["admin"]] as MeResponse["roles"][]) {
      meReturns(roles);
      mockApi();
      const { unmount } = renderIntl(await ManagerHome());
      const links = screen.getAllByRole("link", { name: new RegExp(es.Manager.dashboard.figures.open) });
      expect(links[0]?.getAttribute("href")).toBe("/manager/work-orders?estado=abiertas");
      unmount();
    }
  });
});
