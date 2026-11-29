import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { WorkOrderListItem } from "@aeris/api-client/model";
import { server } from "./server";
import { catalogs, renderIntl } from "./helpers/intl";
import { NUMBERED_ID, USER_ID, WO_NUMBER, makeItem } from "./helpers/fixtures";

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
  useRouter: () => ({ push: vi.fn() }),
}));

import ManagerWorkOrdersPage from "@/app/(app)/manager/work-orders/page";
import { WorkOrderStatusMenu } from "@/components/manager/WorkOrderStatusMenu";
import { OPEN_STATUSES, pageSegments, parseFilter, WORK_ORDER_FILTERS } from "@/lib/manager-work-orders";

const es = catalogs.es;
const LIST_URL = "http://api.test/api/v1/work-orders";
const TECHNICIANS_URL = "http://api.test/api/v1/technicians";

type Status = WorkOrderListItem["status"];
type Totals = Record<Status, number>;
type Params = { estado?: string | string[]; status?: string | string[]; page?: string };

beforeEach(() => {
  vi.stubEnv("API_URL", "http://api.test");
  server.use(http.get(TECHNICIANS_URL, () => HttpResponse.json([{ id: USER_ID, name: "Ana Técnica" }])));
});

const totalsOf = (over: Partial<Totals> = {}): Totals => ({
  pending: 0,
  assigned: 0,
  in_progress: 0,
  pending_approval: 0,
  completed: 0,
  cancelled: 0,
  ...over,
});

// `n` OT de un estado, con id y cliente reconocibles («pending-0», «pending-1»…).
const many = (status: Status, n: number): WorkOrderListItem[] =>
  Array.from({ length: n }, (_, i) =>
    makeItem({ id: `${status}-${i}`, status, customer_name: `Cliente ${status}-${i}` }),
  );

type Call = { status: string | null; limit: number; offset: number };

// API simulada que respeta status, limit y offset, como la real. No conoce otro filtro ni orden.
function mockList(items: WorkOrderListItem[]) {
  const calls: Call[] = [];
  server.use(
    http.get(LIST_URL, ({ request }) => {
      const query = new URL(request.url).searchParams;
      const status = query.get("status");
      const limit = Number(query.get("limit"));
      const offset = Number(query.get("offset") ?? 0);
      calls.push({ status, limit, offset });
      const matching = items.filter((item) => status === null || item.status === status);
      return HttpResponse.json({
        items: matching.slice(offset, offset + limit),
        total: matching.length,
        limit,
        offset,
      });
    }),
  );
  return calls;
}

async function renderList(params: Params = {}, locale: "es" | "en" = "es") {
  return renderIntl(await ManagerWorkOrdersPage({ searchParams: Promise.resolve(params) }), locale);
}

const filterNav = (catalog: typeof es = es) =>
  within(screen.getByRole("navigation", { name: catalog.WorkOrders.manager.filterLabel }));
const trigger = () => filterNav().getByRole("button");
// La opción marcada, esté el desplegable abierto o cerrado.
const activeOption = () => filterNav().getByRole("link", { current: "page", hidden: true });
// «Estado: Abiertas (10)»
const triggerText = (label: string, count: number) => `Estado: ${label} (${count})`;
const cardHrefs = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("main > ul > li > a")).map((a) =>
    a.getAttribute("href")!.replace("/manager/work-orders/", ""),
  );
const ids = (items: WorkOrderListItem[]) => items.map((item) => item.id);

// Una OT de cada estado, llegadas de la API en un orden que no es el de los bloques.
const ONE_OF_EACH = (["completed", "pending", "cancelled", "assigned", "pending_approval", "in_progress"] as const)
  .flatMap((status) => many(status, 1));
const BLOCK_ORDER = ["pending_approval-0", "in_progress-0", "assigned-0", "pending-0", "completed-0", "cancelled-0"];

describe("lectura del filtro desde la URL", () => {
  const SLUGS = [
    ["abiertas", null],
    ["pendientes", "pending"],
    ["asignadas", "assigned"],
    ["en-ejecucion", "in_progress"],
    ["pendientes-aprobacion", "pending_approval"],
    ["finalizadas", "completed"],
    ["canceladas", "cancelled"],
    ["todas", null],
  ] as const;

  test("parseFilter acepta cada valor de ?estado=", () => {
    for (const [slug] of SLUGS) expect(parseFilter(slug)).toBe(slug);
  });

  test("ausente, desconocido, vacío, repetido o con trampa → «todas»", () => {
    const junk: Array<string | string[] | undefined> = [
      undefined,
      "",
      "zzz",
      "TODAS",
      " todas",
      "assigned",
      ["todas", "canceladas"],
      "__proto__",
      "constructor",
      "toString",
    ];
    for (const raw of junk) expect(parseFilter(raw)).toBe("todas");
  });

  test.each(SLUGS.filter(([, status]) => status !== null))(
    "?estado=%s muestra solo las OT en %s y marca su opción",
    async (slug, status) => {
      mockList(ONE_OF_EACH);
      const { container } = await renderList({ estado: slug });
      expect(cardHrefs(container)).toEqual([`${status}-0`]);
      expect(activeOption().getAttribute("href")).toBe(`/manager/work-orders?estado=${slug}`);
    },
  );

  test("un ?estado= desconocido no llega a la API: se piden solo estados del contrato", async () => {
    const calls = mockList(ONE_OF_EACH);
    await renderList({ estado: "zzz" });
    for (const call of calls) expect(Object.keys(totalsOf())).toContain(call.status);
  });

  test.each([
    [{ status: "assigned" }, "/manager/work-orders?estado=asignadas"],
    [{ status: "pending_approval", page: "2" }, "/manager/work-orders?estado=pendientes-aprobacion&page=2"],
  ])("el enlace antiguo %o redirige al formato nuevo", async (params, target) => {
    await expect(renderList(params)).rejects.toThrow(new RegExp(`^REDIRECT:${target.replace("?", "\\?")}$`));
  });

  test("con ?estado= manda ?estado= y un ?status= sobrante se ignora", async () => {
    mockList(ONE_OF_EACH);
    const { container } = await renderList({ estado: "canceladas", status: "assigned" });
    expect(cardHrefs(container)).toEqual(["cancelled-0"]);
  });

  test("un ?status= no válido no redirige: se ve «Todas»", async () => {
    mockList(ONE_OF_EACH);
    await renderList({ status: "zzz" });
    expect(trigger().textContent).toContain(es.WorkOrders.manager.filterAll);
  });
});

describe("filtro por defecto: Todas", () => {
  // Dos por estado: así la petición de filas (limit 2) se distingue de la del contador (limit 1).
  const TWO_OF_EACH = (["completed", "pending", "cancelled", "assigned", "pending_approval", "in_progress"] as const)
    .flatMap((status) => many(status, 2));
  const twice = (statuses: readonly Status[]) => statuses.flatMap((status) => [`${status}-0`, `${status}-1`]);

  test("sin parámetro marca «Todas» y las pinta por bloques, primero las abiertas", async () => {
    const calls = mockList(TWO_OF_EACH);
    const { container } = await renderList();
    expect(trigger().textContent).toBe(triggerText(es.WorkOrders.manager.filterAll, 12));
    expect(activeOption().getAttribute("href")).toBe("/manager/work-orders?estado=todas");
    expect(cardHrefs(container)).toEqual(twice([...OPEN_STATUSES, "completed", "cancelled"]));
    expect(calls.filter((c) => c.limit > 1)).toHaveLength(6);
  });

  test("?estado=abiertas sigue filtrando: sin finalizadas ni canceladas", async () => {
    const calls = mockList(TWO_OF_EACH);
    const { container } = await renderList({ estado: "abiertas" });
    expect(trigger().textContent).toBe(triggerText(es.WorkOrders.manager.filterOpen, 8));
    expect(activeOption().getAttribute("href")).toBe("/manager/work-orders?estado=abiertas");
    expect(cardHrefs(container)).toEqual(twice(OPEN_STATUSES));
    expect(calls.filter((c) => c.limit > 1).map((c) => c.status).sort()).toEqual([...OPEN_STATUSES].sort());
  });

  test("solo finalizadas: sin parámetro se ven; en «Abiertas», mensaje de vacío", async () => {
    mockList(many("completed", 2));
    const { container, unmount } = await renderList();
    expect(cardHrefs(container)).toEqual(["completed-0", "completed-1"]);
    unmount();
    await renderList({ estado: "abiertas" });
    expect(screen.getByText(es.WorkOrders.manager.empty)).toBeTruthy();
  });
});

describe("desplegable de estado y contadores", () => {
  const ITEMS = [
    ...many("pending", 2),
    ...many("assigned", 3),
    ...many("in_progress", 1),
    ...many("pending_approval", 4),
    ...many("completed", 120),
    ...many("cancelled", 5),
  ];

  const expected = (m: typeof es.WorkOrders) => [
    [`${m.manager.filterOpen} (10)`, "abiertas"],
    [`${m.status.pending} (2)`, "pendientes"],
    [`${m.status.assigned} (3)`, "asignadas"],
    [`${m.status.in_progress} (1)`, "en-ejecucion"],
    [`${m.manager.toApprove} (4)`, "pendientes-aprobacion"],
    [`${m.status.completed} (120)`, "finalizadas"],
    [`${m.status.cancelled} (5)`, "canceladas"],
    [`${m.manager.filterAll} (135)`, "todas"],
  ];
  // El ✓ de la opción marcada es decorativo: no forma parte del texto.
  const rendered = (catalog: typeof es = es) =>
    filterNav(catalog)
      .getAllByRole("link", { hidden: true })
      .map((a) => [a.textContent!.replace("✓", ""), a.getAttribute("href")!.replace("/manager/work-orders?estado=", "")]);

  test("cerrado: una sola línea con el estado elegido y su contador; las opciones no se ven", async () => {
    mockList(ITEMS);
    await renderList();
    expect(trigger().textContent).toBe("Estado: Todas (135)");
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(filterNav().queryAllByRole("link")).toHaveLength(0);
  });

  test.each([
    ["finalizadas", "Estado: Finalizada (120)"],
    ["pendientes-aprobacion", "Estado: Por aprobar (4)"],
    ["todas", "Estado: Todas (135)"],
  ])("?estado=%s se lee de la URL: «%s»", async (estado, text) => {
    mockList(ITEMS);
    await renderList({ estado });
    expect(trigger().textContent).toBe(text);
  });

  test("abierto: ocho opciones en orden, cada una con su contador y su ?estado=", async () => {
    mockList(ITEMS);
    await renderList();
    await userEvent.click(trigger());
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    expect(filterNav().getAllByRole("link")).toHaveLength(8);
    expect(rendered()).toEqual(expected(es.WorkOrders));
    expect(WORK_ORDER_FILTERS).toHaveLength(8);
  });

  test("el nombre accesible de la opción marcada no incluye el ✓", async () => {
    mockList(ITEMS);
    await renderList({ estado: "asignadas" });
    await userEvent.click(trigger());
    const option = filterNav().getByRole("link", { name: "Asignada (3)" });
    expect(option.getAttribute("aria-current")).toBe("page");
    expect(filterNav().getAllByRole("link", { current: "page" })).toHaveLength(1);
  });

  test("elegir una opción escribe ?estado= sin ?page=, cierra y deja el foco en el botón", async () => {
    mockList(ITEMS);
    await renderList({ estado: "finalizadas", page: "3" });
    await userEvent.click(trigger());
    const option = filterNav().getByRole("link", { name: "Cancelada (5)" });
    expect(option.getAttribute("href")).toBe("/manager/work-orders?estado=canceladas");
    // jsdom no navega: se evita su aviso.
    option.addEventListener("click", (event) => event.preventDefault());
    await userEvent.click(option);
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger());
  });

  test("teclado: Enter abre, Tab recorre las opciones y Esc cierra y devuelve el foco", async () => {
    mockList(ITEMS);
    await renderList();
    trigger().focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.tab();
    expect(document.activeElement).toBe(filterNav().getByRole("link", { name: "Abiertas (10)" }));
    await userEvent.tab();
    expect(document.activeElement).toBe(filterNav().getByRole("link", { name: "Pendiente (2)" }));
    await userEvent.keyboard("{Escape}");
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger());
  });

  test("se cierra con un clic fuera, al salir con Tab y al pulsar otra vez el botón", async () => {
    renderIntl(
      <>
        <WorkOrderStatusMenu active="abiertas" totals={totalsOf()} />
        <button type="button">fuera</button>
      </>,
    );
    const outside = screen.getByRole("button", { name: "fuera" });
    const expanded = () => trigger().getAttribute("aria-expanded");

    await userEvent.click(trigger());
    await userEvent.click(outside);
    expect(expanded()).toBe("false");

    await userEvent.click(trigger());
    filterNav().getAllByRole("link").at(-1)!.focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(outside);
    expect(expanded()).toBe("false");

    await userEvent.click(trigger());
    await userEvent.click(trigger());
    expect(expanded()).toBe("false");
  });

  test("el botón dice qué lista controla", () => {
    renderIntl(<WorkOrderStatusMenu active="abiertas" totals={totalsOf()} />);
    const list = filterNav().getByRole("list", { hidden: true });
    expect(trigger().getAttribute("aria-controls")).toBe(list.id);
    expect(list.id).not.toBe("");
  });

  test("botón y opciones son táctiles (44 px)", async () => {
    mockList(ITEMS);
    await renderList();
    await userEvent.click(trigger());
    for (const element of [trigger(), ...filterNav().getAllByRole("link")]) {
      expect(element.classList.contains("touch-target")).toBe(true);
    }
  });

  test("en inglés, mismos valores de ?estado= y textos del catálogo inglés", async () => {
    mockList(ITEMS);
    renderIntl(await ManagerWorkOrdersPage({ searchParams: Promise.resolve({}) }), "en");
    const en = catalogs.en as unknown as typeof es;
    expect(filterNav(en).getByRole("button").textContent).toBe("Status: All (135)");
    expect(rendered(en)).toEqual(expected(en.WorkOrders));
  });

  test("los contadores no cambian al cambiar de filtro ni de página", async () => {
    mockList(ITEMS);
    await renderList({ estado: "finalizadas", page: "3" });
    expect(rendered()).toEqual(expected(es.WorkOrders));
  });

  test("los contadores salen del total, con una petición de una fila por estado", async () => {
    const calls = mockList(ITEMS);
    await renderList({ estado: "canceladas" });
    expect(calls.filter((c) => c.limit === 1).map((c) => c.status).sort()).toEqual(Object.keys(totalsOf()).sort());
  });

  test("si falla el total de un estado, la página lanza: no pinta ceros falsos", async () => {
    server.use(
      http.get(LIST_URL, ({ request }) =>
        new URL(request.url).searchParams.get("status") === "cancelled"
          ? HttpResponse.json({}, { status: 500 })
          : HttpResponse.json({ items: [], total: 0, limit: 1, offset: 0 }),
      ),
    );
    await expect(renderList()).rejects.toThrow("api_error_500");
  });
});

describe("texto «Por aprobar» en la lista", () => {
  test.each([
    ["es", "Por aprobar"],
    ["en", "Pending approval"],
  ] as const)("chip de la tarjeta (%s) → «%s»", async (locale, text) => {
    mockList(many("pending_approval", 1));
    const { container } = await renderList({}, locale);
    const card = within(container.querySelector<HTMLElement>("main > ul")!);
    expect(card.getByText(text)).toBeTruthy();
    expect(card.queryByText("Pendiente de aprobación")).toBeNull();
    // El mismo texto que la cifra del dashboard.
    expect(catalogs[locale].WorkOrders.manager.toApprove).toBe(catalogs[locale].Manager.dashboard.figures.pendingApproval);
  });

  test("en español, «Pendiente de aprobación» no aparece en ningún sitio de la lista", async () => {
    mockList(many("pending_approval", 2));
    const { container } = await renderList();
    expect(container.textContent).not.toContain("Pendiente de aprobación");
  });
});

describe("cabecera de la lista", () => {
  test("no hay «Volver al panel» ni ningún enlace a /manager", async () => {
    mockList(ONE_OF_EACH);
    const { container } = await renderList();
    expect(screen.queryByText("Volver al panel")).toBeNull();
    expect(container.querySelector('a[href="/manager"]')).toBeNull();
  });

  test.each(["es", "en"] as const)("«Nueva OT» es un botón «+» con nombre accesible (%s)", async (locale) => {
    mockList(ONE_OF_EACH);
    await renderList({}, locale);
    const link = screen.getByRole("link", { name: catalogs[locale].WorkOrders.manager.newWorkOrder });
    expect(link.getAttribute("href")).toBe("/manager/work-orders/new");
    expect(link.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
  });
});

describe("orden de «Todas»", () => {
  test("primero las abiertas, por bloques, y después finalizadas y canceladas", async () => {
    mockList(ONE_OF_EACH);
    const { container } = await renderList({ estado: "todas" });
    expect(cardHrefs(container)).toEqual(BLOCK_ORDER);
  });

  test("dentro de un bloque respeta el orden de la API", async () => {
    mockList([...many("completed", 1), ...many("assigned", 3)]);
    const { container } = await renderList({ estado: "todas" });
    expect(cardHrefs(container)).toEqual(["assigned-0", "assigned-1", "assigned-2", "completed-0"]);
  });

  // 30 por aprobar + 40 asignadas (70 abiertas) y 80 finalizadas.
  const LONG = [...many("completed", 80), ...many("assigned", 40), ...many("pending_approval", 30)];
  const ORDERED = [...many("pending_approval", 30), ...many("assigned", 40), ...many("completed", 80)];

  test.each([1, 2, 3])("la página %i es el tramo exacto de la lista ordenada, sin saltos ni repetidas", async (page) => {
    mockList(LONG);
    const { container } = await renderList({ estado: "todas", page: String(page) });
    expect(cardHrefs(container)).toEqual(ids(ORDERED.slice((page - 1) * 50, page * 50)));
  });

  test("solo pide filas a los estados que caen en la página", async () => {
    const calls = mockList(LONG);
    await renderList({ estado: "todas", page: "2" });
    expect(calls.filter((c) => c.limit > 1)).toEqual([
      { status: "assigned", offset: 20, limit: 20 },
      { status: "completed", offset: 0, limit: 30 },
    ]);
  });

  test("pageSegments: tramos que cruzan bloques, estados vacíos y fin de lista", () => {
    const totals = totalsOf({ pending_approval: 2, pending: 3, cancelled: 1 });
    const statuses = ["pending_approval", "in_progress", "pending", "cancelled"] as const;
    expect(pageSegments(statuses, totals, 0, 50)).toEqual([
      { status: "pending_approval", offset: 0, limit: 2 },
      { status: "pending", offset: 0, limit: 3 },
      { status: "cancelled", offset: 0, limit: 1 },
    ]);
    expect(pageSegments(statuses, totals, 3, 2)).toEqual([{ status: "pending", offset: 1, limit: 2 }]);
    expect(pageSegments(statuses, totals, 6, 50)).toEqual([]);
  });

  test("una OT que cambia de estado entre peticiones no sale dos veces", async () => {
    const twice = (status: Status) =>
      makeItem({ id: "wo-x", status, updated_at: status === "completed" ? "2026-07-02T08:00:00Z" : "2026-07-01T08:00:00Z" });
    mockList([twice("pending_approval"), twice("completed")]);
    const { container } = await renderList({ estado: "todas" });
    expect(cardHrefs(container)).toEqual(["wo-x"]);
  });
});

describe("paginación", () => {
  test("conserva el filtro", async () => {
    mockList(many("assigned", 120));
    await renderList({ estado: "asignadas", page: "2" });
    const pager = within(screen.getByRole("navigation", { name: es.Pagination.label }));
    expect(pager.getByRole("link", { name: es.Pagination.previous }).getAttribute("href")).toBe(
      "/manager/work-orders?estado=asignadas",
    );
    expect(pager.getByRole("link", { name: es.Pagination.next }).getAttribute("href")).toBe(
      "/manager/work-orders?estado=asignadas&page=3",
    );
  });

  test("una página pasada de la última lleva a la última, conservando el filtro", async () => {
    mockList(many("assigned", 120));
    await expect(renderList({ estado: "asignadas", page: "9" })).rejects.toThrow(
      "REDIRECT:/manager/work-orders?estado=asignadas&page=3",
    );
  });

  test("?page= basura es la página 1", async () => {
    for (const page of ["abc", "0", "-3", ""]) {
      const calls = mockList(many("assigned", 3));
      const { unmount } = await renderList({ estado: "asignadas", page });
      expect(calls.filter((c) => c.limit > 1).map((c) => c.offset)).toEqual([0]);
      unmount();
    }
  });
});

describe("tarjeta de OT", () => {
  const card = () => screen.getByRole("link", { name: /Hotel Mar/ });

  test("Nº de OT arriba, cliente, población, estado y fecha; enlaza al detalle", async () => {
    mockList([makeItem({ id: NUMBERED_ID, scheduled_date: "2026-07-14" })]);
    await renderList();
    const link = card();
    expect(link.getAttribute("href")).toBe(`/manager/work-orders/${NUMBERED_ID}`);
    expect(link.firstElementChild).toBe(within(link).getByText(`OT ${WO_NUMBER}`));
    expect(within(link).getByText("Gijón")).toBeTruthy();
    expect(within(link).getByText(es.WorkOrders.status.assigned)).toBeTruthy();
    expect(within(link).getByText("14/07/2026").className).toContain("tabular-nums");
  });

  test("no muestra la instalación ni el técnico", async () => {
    mockList([makeItem()]);
    await renderList();
    expect(screen.queryByText(/Hotel Mar Centro/)).toBeNull();
    // «Ana Técnica» solo está en el filtro, no en la tarjeta.
    expect(card().textContent).not.toMatch(/Ana Técnica|Sin asignar|Técnico no disponible/);
  });

  test.each([
    ["es", "Sin fecha"],
    ["en", "No date"],
  ] as const)("sin fecha programada (%s) → «%s»", async (locale, text) => {
    mockList([makeItem({ scheduled_date: null })]);
    await renderList({}, locale);
    expect(within(card()).getByText(text)).toBeTruthy();
  });

  test("sin población no deja una línea vacía", async () => {
    mockList([makeItem({ installation_city: null })]);
    await renderList();
    for (const child of Array.from(card().children)) expect(child.textContent).not.toBe("");
  });

  test("en inglés la tarjeta también dice «OT»", async () => {
    mockList([makeItem({ id: NUMBERED_ID })]);
    await renderList({}, "en");
    expect(screen.getByText(`OT ${WO_NUMBER}`)).toBeTruthy();
    expect(screen.queryByText(/\bWO\b/)).toBeNull();
  });
});
