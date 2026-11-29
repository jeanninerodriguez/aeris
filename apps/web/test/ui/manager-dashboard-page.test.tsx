import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { MeResponse, TechnicianOut, WorkOrderListItem } from "@aeris/api-client/model";
import { server } from "./server";
import { catalogs, renderIntl } from "./helpers/intl";
import { NUMBERED_ID, WO_NUMBER, makeItem, makeSession } from "./helpers/fixtures";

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
}));

import ManagerHome, * as pageModule from "@/app/(app)/manager/page";
import { parseFilter } from "@/lib/manager-work-orders";

const API = "http://api.test/api/v1";
const es = catalogs.es;
const ANA: TechnicianOut = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", name: "Ana Técnica" };
const BEA: TechnicianOut = { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", name: "Bea Frío" };
const GONE_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

beforeEach(() => {
  vi.stubEnv("API_URL", "http://api.test");
  // 22:30 UTC del 14 de julio ya es el día 15 en Madrid.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-07-14T22:30:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

type Status = "pending" | "assigned" | "in_progress" | "pending_approval";

function mockApi(
  options: {
    items?: WorkOrderListItem[];
    totals?: Partial<Record<Status, number>>;
    technicians?: TechnicianOut[];
    techniciansStatus?: number;
    listStatus?: number;
    session?: MeResponse;
  } = {},
) {
  const items = options.items ?? [];
  server.use(
    http.get(`${API}/auth/me`, () => HttpResponse.json(options.session ?? makeSession(["manager"]))),
    http.get(`${API}/work-orders`, ({ request }) => {
      if (options.listStatus) return HttpResponse.json({}, { status: options.listStatus });
      const url = new URL(request.url);
      const status = url.searchParams.get("status") as Status;
      const offset = Number(url.searchParams.get("offset"));
      const own = items.filter((i) => i.status === status);
      const total = options.totals?.[status] ?? own.length;
      // Con un total mayor que las filas dadas se simula un estado truncado: cada página trae las
      // filas propias (repetidas, que la pantalla debe deduplicar) o una de relleno sin fecha.
      let page = own.slice(offset, offset + 100);
      if (total > own.length && page.length === 0) {
        page = own.length > 0 ? own : [makeItem({ id: `filler-${status}`, status, assigned_technician_id: null })];
      }
      return HttpResponse.json({ items: page, limit: 100, offset, total });
    }),
    http.get(`${API}/technicians`, () =>
      options.techniciansStatus
        ? HttpResponse.json({}, { status: options.techniciansStatus })
        : HttpResponse.json(options.technicians ?? [ANA, BEA]),
    ),
  );
}

async function renderDashboard(locale: "es" | "en" = "es") {
  return renderIntl(await ManagerHome(), locale);
}

const wo = (id: string, status: Status, over: Partial<WorkOrderListItem> = {}) =>
  makeItem({ id, status, assigned_technician_id: ANA.id, ...over });

const SAMPLE = [
  wo(NUMBERED_ID, "pending_approval", { customer_name: "Hotel Mar", submitted_at: "2026-07-13T08:00:00Z" }),
  wo("aaaa0001-0000-4000-8000-000000000000", "assigned", { customer_name: "Bar Sol", scheduled_date: "2026-07-14" }),
  wo("aaaa0002-0000-4000-8000-000000000000", "in_progress", { customer_name: "Cine Luz", scheduled_date: "2026-07-15" }),
  wo("aaaa0003-0000-4000-8000-000000000000", "assigned", { scheduled_date: "2026-07-20", assigned_technician_id: GONE_ID }),
  wo("aaaa0004-0000-4000-8000-000000000000", "pending", { scheduled_date: "2026-07-21", assigned_technician_id: null }),
  wo("aaaa0005-0000-4000-8000-000000000000", "pending", { scheduled_date: "2026-07-22", assigned_technician_id: null }),
];

const hasClasses = (element: Element, classes: string[]) => {
  for (const name of classes) expect(element.classList.contains(name), `${name} en «${element.className}»`).toBe(true);
};
const follows = (first: Node, second: Node) =>
  Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
const section = (name: string) => screen.getByRole("heading", { level: 2, name }).closest("section")!;
const figureLists = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("ul")).filter((ul) => ul.querySelector('a[href="/manager/work-orders?estado=abiertas"]') && ul.querySelectorAll("a").length === 4);

describe("dashboard: cabecera", () => {
  test("saludo en h1 y empresa y fecha de hoy en Madrid en 16 px, sin botón de alta", async () => {
    mockApi();
    await renderDashboard();
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.textContent).toBe("Hola, Ana Técnica");
    hasClasses(h1, ["font-heading"]);
    const subtitle = screen.getByText("Climas Norte · 15/07/2026");
    hasClasses(subtitle, ["text-body", "text-ink-muted"]);
    expect(follows(h1, subtitle)).toBe(true);
    // El alta de OT vive en el listado, no en el dashboard.
    expect(screen.queryByRole("link", { name: /nueva ot/i })).toBeNull();
    expect(document.querySelector('a[href="/manager/work-orders/new"]')).toBeNull();
  });

  test("sin nombre de empresa, solo la fecha (sin separador suelto)", async () => {
    const session = makeSession(["manager"]);
    mockApi({ session: { ...session, tenant: { ...session.tenant, name: null } } });
    await renderDashboard();
    expect(screen.getByText("15/07/2026")).toBeTruthy();
    expect(screen.queryByText(/·\s*15\/07\/2026/)).toBeNull();
  });

  test("la página es dinámica (sin caché)", () => {
    expect((pageModule as { dynamic?: string }).dynamic).toBe("force-dynamic");
  });
});

describe("dashboard: los enlaces al listado conservan su filtro", () => {
  // Lo que el listado entiende de un enlace, con su misma lectura de ?estado=.
  const filterOf = (link: Element) => {
    const url = new URL(link.getAttribute("href")!, "http://web.test");
    expect(url.pathname).toBe("/manager/work-orders");
    return parseFilter(url.searchParams.get("estado") ?? undefined);
  };

  test("cada cifra abre su filtro; «OT abiertas» lo pide explícito", async () => {
    mockApi({ items: SAMPLE });
    const { container } = await renderDashboard();
    for (const list of figureLists(container)) {
      const links = within(list).getAllByRole("link");
      expect(links.map(filterOf)).toEqual(["abiertas", "en-ejecucion", "pendientes-aprobacion", "pendientes"]);
      for (const link of links) expect(link.getAttribute("href")).toContain("?estado=");
    }
  });

  test("el aviso «Consulta todas las OT» abre «Todas»", async () => {
    mockApi({ items: SAMPLE, totals: { pending: 5000 } });
    await renderDashboard();
    expect(filterOf(screen.getByRole("link", { name: es.Manager.dashboard.attention.incomplete }))).toBe("todas");
  });
});

describe("dashboard: cuatro cifras", () => {
  const totals = { pending: 7, assigned: 5, in_progress: 3, pending_approval: 2 };
  const expected = [
    ["OT abiertas", "17", "/manager/work-orders?estado=abiertas", "text-ink"],
    ["En ejecución", "3", "/manager/work-orders?estado=en-ejecucion", "text-estado-info"],
    ["Por aprobar", "2", "/manager/work-orders?estado=pendientes-aprobacion", "text-estado-aviso"],
    ["Sin asignar", "7", "/manager/work-orders?estado=pendientes", "text-estado-alerta"],
  ] as const;

  test("salen de total, con etiqueta, color y enlace, en las dos posiciones", async () => {
    mockApi({ totals });
    const { container } = await renderDashboard();
    const lists = figureLists(container);
    expect(lists).toHaveLength(2);
    for (const list of lists) {
      const links = within(list).getAllByRole("link");
      links.forEach((link, index) => {
        const [label, value, href, color] = expected[index]!;
        expect(link.getAttribute("href")).toBe(href);
        hasClasses(link, ["touch-target", "bg-surface-raised", "border", "border-line", "rounded-lg"]);
        hasClasses(within(link).getByText(label), ["text-label"]);
        hasClasses(within(link).getByText(value), ["text-[28px]", "font-body", "font-bold", "tabular-nums", color]);
      });
    }
  });

  test("orden del DOM: cabecera, cifras (escritorio), atención, cifras (móvil), barra y técnicos; sin CSS order", async () => {
    mockApi({ items: SAMPLE });
    const { container } = await renderDashboard();
    const lists = figureLists(container);
    expect(lists).toHaveLength(2);
    const desktop = lists[0]!;
    const mobile = lists[1]!;
    // display:none en la copia que no toca: teclado y lector siguen el orden visible.
    hasClasses(desktop, ["hidden", "md:grid", "md:grid-cols-4"]);
    hasClasses(mobile, ["grid", "grid-cols-2", "md:hidden"]);
    const sequence = [
      screen.getByRole("heading", { level: 1 }),
      desktop,
      screen.getByRole("heading", { level: 2, name: es.Manager.dashboard.attention.title }),
      mobile,
      screen.getByRole("heading", { level: 2, name: es.Manager.dashboard.planning.title }),
      screen.getByRole("heading", { level: 2, name: es.Manager.dashboard.technicians.title }),
    ];
    for (let i = 1; i < sequence.length; i += 1) expect(follows(sequence[i - 1]!, sequence[i]!), `paso ${i}`).toBe(true);
    for (const element of container.querySelectorAll("[class]")) {
      expect(element.getAttribute("class")).not.toMatch(/(^|[\s:])-?order-/);
    }
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(3);
  });

  test("ni «Alertas», ni las tarjetas de enlace antiguas, ni degradados o naranja", async () => {
    mockApi({ items: SAMPLE });
    const { container } = await renderDashboard();
    expect(screen.queryByText(/alertas|no realizada|subsanada|envío fallido/i)).toBeNull();
    expect(screen.queryByText(/Consulta tus clientes|Consulta todas las órdenes/)).toBeNull();
    expect(container.querySelector('a[href="/manager/customers"]')).toBeNull();
    expect(container.innerHTML).not.toMatch(/gradient|orange|naranja|F97316|cian-claro|brand-cian/i);
    expect(container.textContent).not.toMatch(/\borden(es)?\b/i);
  });
});

describe("dashboard: requiere tu atención", () => {
  test("cada fila enlaza a la OT con número, cliente, motivo, estado real y chevron decorativo", async () => {
    mockApi({ items: SAMPLE });
    await renderDashboard();
    const links = within(section(es.Manager.dashboard.attention.title)).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual([
      `/manager/work-orders/${NUMBERED_ID}`,
      "/manager/work-orders/aaaa0001-0000-4000-8000-000000000000",
    ]);
    const [ready, late] = links as [HTMLElement, HTMLElement];
    expect(ready.textContent).toContain(`OT ${WO_NUMBER} · Hotel Mar · Lista para aprobar`);
    expect(within(ready).getByText(es.WorkOrders.status.pending_approval)).toBeTruthy();
    expect(late.textContent).toContain("OT AAAA0001 · Bar Sol · Atrasada · programada el 14/07/2026");
    expect(within(late).getByText(es.WorkOrders.status.assigned)).toBeTruthy();
    for (const link of links) {
      hasClasses(link, ["touch-target"]);
      // El texto puede encogerse y partir: sin desbordes a 360 px.
      const text = link.querySelector("[data-row-text]")!;
      hasClasses(text, ["min-w-0", "break-words", "text-body-sm"]);
      const chevron = link.lastElementChild!;
      expect(chevron.tagName.toLowerCase()).toBe("svg");
      expect(chevron.getAttribute("aria-hidden")).toBe("true");
    }
  });

  test("una atrasada en ejecución muestra su estado real", async () => {
    mockApi({ items: [wo("wo-1", "in_progress", { scheduled_date: "2026-07-01" })] });
    await renderDashboard();
    const link = within(section(es.Manager.dashboard.attention.title)).getByRole("link");
    expect(within(link).getByText(es.WorkOrders.status.in_progress)).toBeTruthy();
    expect(link.textContent).toContain("Atrasada · programada el 01/07/2026");
  });

  test("sin nada que revisar: mensaje de vacío", async () => {
    mockApi();
    await renderDashboard();
    const block = section(es.Manager.dashboard.attention.title);
    expect(within(block).getByText("Nada pendiente de revisar.")).toBeTruthy();
    expect(within(block).queryAllByRole("link")).toHaveLength(0);
    expect(within(block).queryByText(es.Manager.dashboard.attention.incomplete)).toBeNull();
  });
});

describe("dashboard: planificación", () => {
  const planning = () => section(es.Manager.dashboard.planning.title);
  const legend = () =>
    within(planning())
      .getAllByRole("listitem")
      .map((li) => li.textContent);

  test("segmentos proporcionales y decorativos, con leyenda de palabra y número (también a cero)", async () => {
    mockApi({
      items: [
        wo("a", "assigned", { scheduled_date: "2026-07-01" }),
        wo("b", "pending", { scheduled_date: "2026-07-20" }),
        wo("c", "in_progress", { scheduled_date: "2026-07-21" }),
        wo("d", "assigned", { scheduled_date: "2026-07-22" }),
      ],
    });
    await renderDashboard();
    const bar = planning().querySelector("[data-planning-bar]") as HTMLElement;
    expect(bar.getAttribute("aria-hidden")).toBe("true");
    const segments = Array.from(bar.children) as HTMLElement[];
    // «Hoy» está a cero: no pinta segmento.
    expect(segments).toHaveLength(2);
    hasClasses(segments[0]!, ["bg-estado-alerta"]);
    hasClasses(segments[1]!, ["bg-estado-neutro"]);
    expect(segments.map((s) => s.style.flexGrow)).toEqual(["1", "3"]);
    expect(legend()).toEqual(["Atrasadas1", "Hoy0", "Próximas3"]);
    expect(within(planning()).queryByText(/Sin fecha/)).toBeNull();
  });

  test("hoy usa estado-info; «Sin fecha: N» va bajo la barra", async () => {
    mockApi({
      items: [wo("a", "assigned", { scheduled_date: "2026-07-15" }), wo("b", "pending", { scheduled_date: null })],
    });
    await renderDashboard();
    const bar = planning().querySelector("[data-planning-bar]")!;
    hasClasses(bar.firstElementChild!, ["bg-estado-info"]);
    const undated = within(planning()).getByText("Sin fecha: 1");
    expect(follows(bar, undated)).toBe(true);
  });

  test("sin OT sin enviar con fecha: mensaje y sin barra; «Sin fecha» se sigue viendo", async () => {
    mockApi({ items: [wo("a", "pending", { scheduled_date: null }), wo("b", "pending", { scheduled_date: null })] });
    await renderDashboard();
    expect(within(planning()).getByText("No hay OT sin enviar con fecha.")).toBeTruthy();
    expect(planning().querySelector("[data-planning-bar]")).toBeNull();
    expect(within(planning()).getByText("Sin fecha: 2")).toBeTruthy();
  });

  test("sin ninguna OT: solo el mensaje", async () => {
    mockApi();
    await renderDashboard();
    expect(within(planning()).getByText("No hay OT sin enviar con fecha.")).toBeTruthy();
    expect(within(planning()).queryByText(/Sin fecha/)).toBeNull();
  });
});

describe("dashboard: OT por técnico", () => {
  const block = () => section(es.Manager.dashboard.technicians.title);
  const bodyRows = () =>
    within(block())
      .getAllByRole("row")
      .slice(1)
      .map((row) => Array.from(row.children).map((cell) => cell.textContent));

  test("tabla semántica con una fila por técnico activo y otra para los no disponibles", async () => {
    mockApi({ items: SAMPLE });
    await renderDashboard();
    const table = within(block()).getByRole("table");
    hasClasses(table, ["w-full", "table-fixed"]);
    const headers = within(table).getAllByRole("columnheader");
    expect(headers.map((h) => h.textContent)).toEqual(["Técnico", "Asignadas", "En ejecución", "Enviadas"]);
    for (const header of headers) {
      expect(header.getAttribute("scope")).toBe("col");
      hasClasses(header, ["text-label"]);
    }
    for (const header of within(table).getAllByRole("rowheader")) {
      expect(header.getAttribute("scope")).toBe("row");
      hasClasses(header, ["text-body-sm", "break-words"]);
    }
    for (const cell of within(table).getAllByRole("cell")) hasClasses(cell, ["text-body-sm", "tabular-nums"]);
    expect(bodyRows()).toEqual([
      ["Ana Técnica", "1", "1", "1"],
      ["Bea Frío", "0", "0", "0"],
      ["Técnico no disponible", "1", "0", "0"],
    ]);
  });

  test("sin técnicos activos: mensaje y sin tabla", async () => {
    mockApi({ technicians: [] });
    await renderDashboard();
    expect(within(block()).getByText("No hay técnicos activos.")).toBeTruthy();
    expect(within(block()).queryByRole("table")).toBeNull();
  });

  test("sin técnicos activos pero con OT de un desactivado: mensaje y su fila (no se pierden)", async () => {
    mockApi({ technicians: [], items: [wo("a", "assigned", { assigned_technician_id: GONE_ID })] });
    await renderDashboard();
    expect(within(block()).getByText("No hay técnicos activos.")).toBeTruthy();
    expect(bodyRows()).toEqual([["Técnico no disponible", "1", "0", "0"]]);
  });
});

describe("dashboard: datos truncados", () => {
  const tooMany = "Hay demasiadas OT para calcular este bloque.";
  const incomplete = "La lista puede estar incompleta. Consulta todas las OT.";

  test("sin barra ni tabla, con aviso (icono y texto); la atención muestra lo cargado y enlaza a todas", async () => {
    mockApi({ items: SAMPLE, totals: { pending: 5000 } });
    const { container } = await renderDashboard();
    for (const title of [es.Manager.dashboard.planning.title, es.Manager.dashboard.technicians.title]) {
      const notice = within(section(title)).getByText(tooMany).closest("[data-notice]")!;
      hasClasses(notice, ["bg-estado-aviso-fondo", "text-estado-aviso"]);
      expect(notice.querySelector("svg[aria-hidden='true']")).toBeTruthy();
    }
    expect(screen.queryByRole("table")).toBeNull();
    expect(container.querySelector("[data-planning-bar]")).toBeNull();
    expect(screen.queryByText("No hay OT sin enviar con fecha.")).toBeNull();
    expect(screen.queryByText("No hay técnicos activos.")).toBeNull();

    const block = section(es.Manager.dashboard.attention.title);
    const all = within(block).getByRole("link", { name: incomplete });
    expect(all.getAttribute("href")).toBe("/manager/work-orders");
    hasClasses(all, ["touch-target", "bg-estado-aviso-fondo", "text-estado-aviso", "text-body-sm"]);
    expect(all.querySelector("svg[aria-hidden='true']")).toBeTruthy();
    // El aviso y las dos filas cargadas.
    expect(within(block).getAllByRole("link")).toHaveLength(3);
    // Las cifras siguen exactas.
    expect(screen.getAllByText(/^5\.?004$/).length).toBeGreaterThan(0);
  });

  test("truncado y sin filas: nunca «Nada pendiente de revisar»", async () => {
    mockApi({ totals: { assigned: 5000 } });
    await renderDashboard();
    const block = section(es.Manager.dashboard.attention.title);
    expect(within(block).queryByText("Nada pendiente de revisar.")).toBeNull();
    expect(within(block).getByRole("link", { name: incomplete })).toBeTruthy();
  });
});

describe("dashboard: errores y acceso", () => {
  test("si el listado falla, la página lanza (error habitual) y no pinta ceros", async () => {
    mockApi({ listStatus: 500 });
    await expect(ManagerHome()).rejects.toThrow("api_error_500");
  });

  test("si /technicians falla, la página lanza", async () => {
    mockApi({ techniciansStatus: 500 });
    await expect(ManagerHome()).rejects.toThrow("api_error_500");
  });

  test("el técnico recibe 404 antes de pedir ningún dato de la empresa", async () => {
    // Solo hay manejador para la sesión: cualquier otra petición haría fallar el test.
    server.use(http.get(`${API}/auth/me`, () => HttpResponse.json(makeSession(["technician"]))));
    await expect(ManagerHome()).rejects.toThrow("NOT_FOUND");
  });
});

describe("dashboard en inglés", () => {
  test("todos los textos salen del catálogo inglés", async () => {
    mockApi({ items: [...SAMPLE, wo("n", "pending", { scheduled_date: null })] });
    await renderDashboard("en");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Hi, Ana Técnica");
    expect(screen.queryByRole("link", { name: /new work order/i })).toBeNull();
    for (const text of ["Needs your attention", "Planning: work orders not yet submitted", "Work orders by technician"]) {
      expect(screen.getByRole("heading", { level: 2, name: text })).toBeTruthy();
    }
    for (const text of ["Open work orders", "Pending approval", "Unassigned", "Overdue", "Today", "Upcoming", "No date: 1", "Technician unavailable"]) {
      expect(screen.getAllByText(text).length, text).toBeGreaterThan(0);
    }
    expect(screen.getByRole("link", { name: new RegExp(`OT ${WO_NUMBER} · Hotel Mar · Ready to approve`) })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Overdue · scheduled for 14\/07\/2026/ })).toBeTruthy();
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Technician",
      "Assigned",
      "In progress",
      "Submitted",
    ]);
  });
});

describe("catálogos del dashboard", () => {
  const texts = (locale: "es" | "en") => {
    const d = catalogs[locale].Manager.dashboard;
    return [
      d.greeting,
      d.figures.open, d.figures.inProgress, d.figures.pendingApproval, d.figures.unassigned,
      d.attention.title, d.attention.ready, d.attention.overdue, d.attention.empty,
      d.planning.title, d.planning.overdue, d.planning.today, d.planning.upcoming, d.planning.undated, d.planning.empty,
      d.technicians.title, d.technicians.technician, d.technicians.assigned, d.technicians.inProgress,
      d.technicians.submitted, d.technicians.empty,
      d.tooMany, d.attention.incomplete,
    ];
  };

  test("textos exactos en español", () => {
    expect(texts("es")).toEqual([
      "Hola, {name}",
      "OT abiertas", "En ejecución", "Por aprobar", "Sin asignar",
      "Requiere tu atención", "Lista para aprobar", "Atrasada · programada el {date}", "Nada pendiente de revisar.",
      "Planificación de OT sin enviar", "Atrasadas", "Hoy", "Próximas", "Sin fecha: {count}", "No hay OT sin enviar con fecha.",
      "OT por técnico", "Técnico", "Asignadas", "En ejecución", "Enviadas", "No hay técnicos activos.",
      "Hay demasiadas OT para calcular este bloque.", "La lista puede estar incompleta. Consulta todas las OT.",
    ]);
  });

  test("textos exactos en inglés británico", () => {
    expect(texts("en")).toEqual([
      "Hi, {name}",
      "Open work orders", "In progress", "Pending approval", "Unassigned",
      "Needs your attention", "Ready to approve", "Overdue · scheduled for {date}", "Nothing waiting for review.",
      "Planning: work orders not yet submitted", "Overdue", "Today", "Upcoming", "No date: {count}",
      "No dated work orders waiting to be submitted.",
      "Work orders by technician", "Technician", "Assigned", "In progress", "Submitted", "No active technicians.",
      "There are too many work orders to calculate this section.", "This list may be incomplete. See all work orders.",
    ]);
  });

  test("sin la clave del botón de alta; el listado conserva la suya y los estados no cambian", () => {
    for (const locale of ["es", "en"] as const) {
      expect("newWorkOrder" in catalogs[locale].Manager.dashboard).toBe(false);
      expect(catalogs[locale].WorkOrders.manager.newWorkOrder).toBeTruthy();
    }
    expect(catalogs.es.WorkOrders.status.pending_approval).toBe("Pendiente de aprobación");
  });

  test("no quedan las claves de la portada antigua", () => {
    for (const locale of ["es", "en"] as const) {
      expect(Object.keys(catalogs[locale].Manager).sort()).toEqual(["dashboard", "nav"]);
    }
  });
});
