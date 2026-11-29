import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { TechnicianOut, WorkOrderListItem } from "@aeris/api-client/model";
import { server } from "./server";
import { catalogs, renderIntl } from "./helpers/intl";
import { makeItem } from "./helpers/fixtures";

const push = vi.hoisted(() => vi.fn());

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
  useRouter: () => ({ push, refresh: vi.fn(), replace: vi.fn() }),
}));

import ManagerWorkOrdersPage from "@/app/(app)/manager/work-orders/page";
import { listUrl, parseSearch, readListFilters, toApiFilters } from "@/lib/manager-work-orders-search";

const es = catalogs.es;
const API = "http://api.test/api/v1";
const ANA: TechnicianOut = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", name: "Ana Técnica" };
const LUIS: TechnicianOut = { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", name: "Luis Frío" };
const GONE_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const BASE = "/manager/work-orders";

beforeEach(() => {
  vi.stubEnv("API_URL", "http://api.test");
  push.mockReset();
});

type Params = {
  estado?: string | string[];
  status?: string;
  page?: string;
  buscar?: string | string[];
  tecnico?: string | string[];
};

const many = (n: number, over: Partial<WorkOrderListItem> = {}): WorkOrderListItem[] =>
  Array.from({ length: n }, (_, i) => makeItem({ id: `wo-${over.status ?? "assigned"}-${i}`, ...over }));

// API simulada con los filtros de la real. Guarda la consulta de cada petición al listado.
function mockApi(items: WorkOrderListItem[] = [], technicians: TechnicianOut[] = [ANA, LUIS]) {
  const queries: URLSearchParams[] = [];
  server.use(
    http.get(`${API}/technicians`, () => HttpResponse.json(technicians)),
    http.get(`${API}/work-orders`, ({ request }) => {
      const query = new URL(request.url).searchParams;
      queries.push(query);
      const status = query.get("status");
      const customer = query.get("customer")?.toLowerCase();
      const number = query.get("number")?.toLowerCase();
      const technician = query.get("technician_id");
      const limit = Number(query.get("limit"));
      const offset = Number(query.get("offset") ?? 0);
      const matching = items.filter(
        (item) =>
          (status === null || item.status === status) &&
          (customer === undefined || item.customer_name.toLowerCase().includes(customer)) &&
          (number === undefined || item.id.startsWith(number)) &&
          (technician === null || item.assigned_technician_id === technician),
      );
      return HttpResponse.json({
        items: matching.slice(offset, offset + limit),
        total: matching.length,
        limit,
        offset,
      });
    }),
  );
  return queries;
}

async function renderList(params: Params = {}, locale: "es" | "en" = "es") {
  return renderIntl(await ManagerWorkOrdersPage({ searchParams: Promise.resolve(params) }), locale);
}

const searchBox = () => screen.getByRole("searchbox", { name: es.WorkOrders.manager.search.label });
const searchButton = () => screen.getByRole("button", { name: es.WorkOrders.manager.search.submit });
const statusNav = () => within(screen.getByRole("navigation", { name: es.WorkOrders.manager.filterLabel }));
const technicianNav = () =>
  within(screen.getByRole("navigation", { name: es.WorkOrders.manager.technicianFilter.label }));
const clearLinks = () => screen.queryAllByRole("link", { name: es.WorkOrders.manager.clearFilters });
const hrefs = (links: HTMLElement[]) => links.map((link) => link.getAttribute("href"));

describe("regla del cuadro de búsqueda", () => {
  test.each([
    ["391e5ec9", "391E5EC9"],
    ["  391E  ", "391E"],
    ["7", "7"],
    ["OT 391E5EC9", "391E5EC9"],
    ["OT-391e", "391E"],
    ["ot391e", "391E"],
    ["#391E", "391E"],
    ["  OT-  391E ", "391E"],
    ["cafe1", "CAFE1"],
  ])("«%s» es el número %s", (text, value) => {
    expect(parseSearch(text)).toEqual({ kind: "number", value });
  });

  test.each([
    ["CAFE", "CAFE"],
    ["bebe", "bebe"],
    ["  Hotel Mar  ", "Hotel Mar"],
    ["123456789", "123456789"],
    ["391E-5EC9", "391E-5EC9"],
    // El prefijo solo se quita para leer un número: el nombre del cliente no se recorta.
    ["Otero", "Otero"],
    ["OT Norte", "OT Norte"],
    ["#Hotel", "#Hotel"],
    ["Ño", "Ño"],
    ["a".repeat(100), "a".repeat(100)],
  ])("«%s» se busca como cliente", (text, value) => {
    expect(parseSearch(text)).toEqual({ kind: "customer", value });
  });

  test.each(["", "   "])("vacío «%s»: no hay búsqueda", (text) => {
    expect(parseSearch(text)).toEqual({ kind: "empty" });
  });

  test.each([
    "a",
    " é ",
    "OT",
    "ot-",
    "#",
    "OT-  ",
    "a".repeat(101),
    // La API rechaza los caracteres de control: no se envían.
    "Hot\u0000el",
    "a\u0085",
  ])("«%s» no se puede buscar", (text) => {
    expect(parseSearch(text)).toEqual({ kind: "invalid" });
  });
});

describe("lectura y escritura de la URL", () => {
  test("sin parámetros no hay filtros ni nada que enviar a la API", () => {
    const filters = readListFilters({});
    expect(filters).toEqual({ searchText: "", search: { kind: "empty" }, technicianId: null });
    expect(toApiFilters(filters)).toStrictEqual({});
  });

  test("?buscar= y ?tecnico= se leen, recortados", () => {
    const filters = readListFilters({ buscar: "  OT-391e ", tecnico: ANA.id });
    expect(filters.searchText).toBe("OT-391e");
    expect(toApiFilters(filters)).toStrictEqual({ number: "391E", technician_id: ANA.id });
    expect(toApiFilters(readListFilters({ buscar: "Hotel" }))).toStrictEqual({ customer: "Hotel" });
  });

  test("valores vacíos, repetidos o que no son UUID no se envían", () => {
    for (const params of [
      { buscar: "", tecnico: "" },
      { buscar: "   " },
      { buscar: ["Hotel", "Mar"], tecnico: [ANA.id, LUIS.id] },
      { tecnico: "zzz" },
      { buscar: "a" },
    ]) {
      expect(toApiFilters(readListFilters(params))).toStrictEqual({});
    }
  });

  test("listUrl escribe estado, buscar, tecnico y page en ese orden", () => {
    const filters = readListFilters({ buscar: "Hotel Mar & Co", tecnico: ANA.id });
    expect(listUrl("todas", filters, 2)).toBe(
      `${BASE}?estado=todas&buscar=Hotel+Mar+%26+Co&tecnico=${ANA.id}&page=2`,
    );
  });

  test("listUrl omite la página 1 y lo que no es un filtro válido", () => {
    expect(listUrl("abiertas", readListFilters({ buscar: "a", tecnico: "zzz" }), 1)).toBe(
      `${BASE}?estado=abiertas`,
    );
  });
});

describe("la página envía los filtros a la API", () => {
  test("todas las peticiones llevan los filtros y ningún parámetro vacío", async () => {
    const queries = mockApi(many(3, { assigned_technician_id: ANA.id }));
    await renderList({ buscar: "hotel", tecnico: ANA.id });
    expect(queries.length).toBeGreaterThan(6);
    for (const query of queries) {
      expect(query.get("customer")).toBe("hotel");
      expect(query.get("technician_id")).toBe(ANA.id);
      expect(query.has("number")).toBe(false);
      for (const value of query.values()) expect(["", "null", "undefined"]).not.toContain(value);
    }
  });

  test("un número va como number y no como customer", async () => {
    const queries = mockApi();
    await renderList({ buscar: "OT-391e" });
    for (const query of queries) {
      expect(query.get("number")).toBe("391E");
      expect(query.has("customer")).toBe(false);
      expect(query.has("technician_id")).toBe(false);
    }
  });

  test("sin filtros, o con filtros no válidos, solo van status, limit y offset", async () => {
    for (const params of [{}, { buscar: "", tecnico: "" }, { buscar: "a", tecnico: "zzz" }]) {
      const queries = mockApi(many(1));
      const { unmount } = await renderList(params);
      for (const query of queries) {
        for (const key of query.keys()) expect(["status", "limit", "offset"]).toContain(key);
      }
      unmount();
    }
  });

  test("el enlace antiguo ?status= redirige conservando los filtros", async () => {
    await expect(renderList({ status: "assigned", buscar: "Hotel", tecnico: ANA.id })).rejects.toThrow(
      `REDIRECT:${BASE}?estado=asignadas&buscar=Hotel&tecnico=${ANA.id}`,
    );
  });
});

describe("contadores con filtros", () => {
  const ITEMS = [
    ...many(2, { status: "assigned", customer_name: "Hotel Mar", assigned_technician_id: ANA.id }),
    ...many(3, { status: "completed", customer_name: "Hotel Mar", assigned_technician_id: ANA.id }),
    ...many(4, { status: "pending", customer_name: "Clínica Sol", assigned_technician_id: LUIS.id }),
  ];

  const options = () =>
    statusNav()
      .getAllByRole("link", { hidden: true })
      .map((link) => link.textContent!.replace("✓", ""));

  test("el botón y las opciones cuentan solo lo que cumple búsqueda y técnico", async () => {
    mockApi(ITEMS);
    await renderList({ buscar: "hotel", tecnico: ANA.id });
    expect(statusNav().getByRole("button").textContent).toBe("Estado: Todas (5)");
    expect(options()).toEqual([
      "Abiertas (2)",
      "Pendiente (0)",
      "Asignada (2)",
      "En ejecución (0)",
      "Por aprobar (0)",
      "Finalizada (3)",
      "Cancelada (0)",
      "Todas (5)",
    ]);
  });

  test("elegir otro estado conserva búsqueda y técnico, y vuelve a la página 1", async () => {
    mockApi(many(120, { assigned_technician_id: ANA.id }));
    await renderList({ buscar: "hotel", tecnico: ANA.id, page: "2" });
    const links = statusNav().getAllByRole("link", { hidden: true });
    expect(links[6]!.getAttribute("href")).toBe(`${BASE}?estado=canceladas&buscar=hotel&tecnico=${ANA.id}`);
    for (const href of hrefs(links)) expect(href).not.toContain("page=");
  });
});

describe("paginación con filtros", () => {
  const ITEMS = many(120, { assigned_technician_id: ANA.id });

  test("anterior y siguiente conservan estado, búsqueda y técnico", async () => {
    mockApi(ITEMS);
    await renderList({ estado: "asignadas", buscar: "hotel", tecnico: ANA.id, page: "2" });
    const pager = within(screen.getByRole("navigation", { name: es.Pagination.label }));
    const query = `estado=asignadas&buscar=hotel&tecnico=${ANA.id}`;
    expect(pager.getByRole("link", { name: es.Pagination.previous }).getAttribute("href")).toBe(
      `${BASE}?${query}`,
    );
    expect(pager.getByRole("link", { name: es.Pagination.next }).getAttribute("href")).toBe(
      `${BASE}?${query}&page=3`,
    );
  });

  test("una página pasada de la última redirige conservando los filtros", async () => {
    mockApi(ITEMS);
    await expect(
      renderList({ estado: "asignadas", buscar: "hotel", tecnico: ANA.id, page: "9" }),
    ).rejects.toThrow(`REDIRECT:${BASE}?estado=asignadas&buscar=hotel&tecnico=${ANA.id}&page=3`);
  });
});

describe("cuadro de búsqueda", () => {
  async function submit(text: string, params: Params = {}) {
    mockApi(many(1));
    await renderList(params);
    await userEvent.clear(searchBox());
    if (text !== "") await userEvent.type(searchBox(), text);
    await userEvent.keyboard("{Enter}");
  }

  test("muestra el texto de ?buscar=", async () => {
    mockApi(many(1));
    await renderList({ buscar: "OT-391e" });
    expect((searchBox() as HTMLInputElement).value).toBe("OT-391e");
  });

  test("escribir no navega; Enter sí, a la página 1 y conservando estado y técnico", async () => {
    mockApi(many(120, { assigned_technician_id: ANA.id }));
    await renderList({ estado: "asignadas", tecnico: ANA.id, page: "2" });
    await userEvent.type(searchBox(), "  Hotel Mar ");
    expect(push).not.toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");
    expect(push.mock.calls).toEqual([[`${BASE}?estado=asignadas&buscar=Hotel+Mar&tecnico=${ANA.id}`]]);
  });

  test("el botón de lupa «Buscar» envía igual que Enter", async () => {
    mockApi(many(1));
    await renderList();
    await userEvent.type(searchBox(), "OT 391e");
    await userEvent.click(searchButton());
    expect(push.mock.calls).toEqual([[`${BASE}?estado=todas&buscar=OT+391e`]]);
  });

  test("vaciar el cuadro y enviar quita la búsqueda, sin parámetro vacío ni aviso", async () => {
    await submit("", { buscar: "Hotel" });
    expect(push.mock.calls).toEqual([[`${BASE}?estado=todas`]]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test.each(["a", "OT", "#"])("«%s» no se envía y avisa junto al cuadro", async (text) => {
    await submit(text);
    expect(push).not.toHaveBeenCalled();
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe(es.WorkOrders.manager.search.invalid);
    expect(searchBox().getAttribute("aria-invalid")).toBe("true");
    expect(searchBox().getAttribute("aria-describedby")).toBe(alert.id);
    expect(document.activeElement).toBe(searchBox());
  });

  test("al volver a escribir se quita el aviso", async () => {
    await submit("a");
    await userEvent.type(searchBox(), "b");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(searchBox().getAttribute("aria-invalid")).toBeNull();
  });

  test("un ?buscar= no válido se enseña con el aviso y no filtra", async () => {
    mockApi(many(1));
    await renderList({ buscar: "a" });
    expect((searchBox() as HTMLInputElement).value).toBe("a");
    expect(screen.getByRole("alert").textContent).toBe(es.WorkOrders.manager.search.invalid);
    expect(clearLinks()).toHaveLength(0);
  });

  test("sin JavaScript el formulario envía a la lista con estado y técnico", async () => {
    mockApi(many(1));
    await renderList({ estado: "todas", tecnico: ANA.id });
    const form = screen.getByRole("search") as HTMLFormElement;
    expect(form.getAttribute("action")).toBe(BASE);
    expect(form.querySelector<HTMLInputElement>('input[name="estado"]')!.value).toBe("todas");
    expect(form.querySelector<HTMLInputElement>('input[name="tecnico"]')!.value).toBe(ANA.id);
    expect(searchBox().getAttribute("name")).toBe("buscar");
  });

  test("si cambia la URL, el cuadro muestra el valor nuevo", async () => {
    mockApi(many(1));
    const { rerender } = await renderList({ buscar: "Hotel" });
    const { NextIntlClientProvider } = await import("next-intl");
    rerender(
      <NextIntlClientProvider locale="es" messages={es} timeZone="Europe/Madrid">
        {await ManagerWorkOrdersPage({ searchParams: Promise.resolve({}) })}
      </NextIntlClientProvider>,
    );
    expect((searchBox() as HTMLInputElement).value).toBe("");
  });

  test("cuadro y botón son táctiles (44 px) y el texto del cuadro es de 16 px", async () => {
    mockApi(many(1));
    await renderList();
    for (const element of [searchBox(), searchButton()]) {
      expect(element.classList.contains("touch-target")).toBe(true);
    }
    expect(searchBox().classList.contains("text-body")).toBe(true);
  });

  test("la etiqueta es solo para lectores de pantalla y su texto es el placeholder", async () => {
    mockApi(many(1));
    await renderList();
    const label = screen.getByText(es.WorkOrders.manager.search.label, { selector: "label" });
    expect(label.classList.contains("sr-only")).toBe(true);
    expect(searchBox().getAttribute("placeholder")).toBe(es.WorkOrders.manager.search.label);
  });

  test("«Buscar» es un botón de lupa: icono decorativo, sin texto visible, dentro del cuadro", async () => {
    mockApi(many(1));
    await renderList();
    const button = searchButton();
    expect(button.getAttribute("type")).toBe("submit");
    expect(button.getAttribute("aria-label")).toBe(es.WorkOrders.manager.search.submit);
    expect(button.textContent).toBe("");
    expect(button.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
    expect(button.parentElement).toBe(searchBox().parentElement);
  });

  test("el cuadro mide lo mismo que los desplegables (44 px) y deja sitio a la lupa", async () => {
    mockApi(many(1));
    await renderList();
    for (const element of [searchBox(), statusNav().getByRole("button"), technicianNav().getByRole("button")]) {
      expect(element.classList.contains("h-11")).toBe(true);
    }
    expect(searchBox().classList.contains("pr-11")).toBe(true);
    expect(searchBox().classList.contains("mt-1")).toBe(false);
    expect(searchButton().classList.contains("size-11")).toBe(true);
  });
});

// jsdom no calcula el diseño: se comprueban el orden y las clases que lo fijan.
describe("fila de búsqueda y filtros", () => {
  test("cuadro, Estado, Técnico y «Quitar filtros» van en la misma fila y en ese orden", async () => {
    mockApi(many(1, { assigned_technician_id: ANA.id }));
    await renderList({ tecnico: ANA.id });
    const row = screen.getByRole("search").parentElement!;
    expect(Array.from(row.children)).toEqual([
      screen.getByRole("search"),
      screen.getByRole("navigation", { name: es.WorkOrders.manager.filterLabel }),
      screen.getByRole("navigation", { name: es.WorkOrders.manager.technicianFilter.label }),
      clearLinks()[0],
    ]);
  });

  test("al final de la fila, la lista de técnicos se abre hacia la izquierda para no salirse", async () => {
    mockApi(many(1));
    await renderList();
    const list = (nav: ReturnType<typeof technicianNav>) => nav.getByRole("list", { hidden: true });
    for (const name of ["left-0", "md:left-auto", "md:right-0"]) {
      expect(list(technicianNav()).classList.contains(name), name).toBe(true);
    }
    expect(list(statusNav()).classList.contains("md:right-0")).toBe(false);
  });

  test("apilados en móvil, en fila desde 768 px y sin saltos desde 1024 px", async () => {
    mockApi(many(1));
    await renderList();
    const form = screen.getByRole("search");
    for (const name of ["flex", "flex-col", "md:flex-row", "md:flex-wrap", "lg:flex-nowrap"]) {
      expect(form.parentElement!.classList.contains(name), name).toBe(true);
    }
    // Ancho moderado en fila; en móvil, todo el ancho.
    expect(form.classList.contains("md:max-w-xs")).toBe(true);
  });
});

describe("desplegable de técnicos", () => {
  const trigger = () => technicianNav().getByRole("button");
  const options = () =>
    technicianNav()
      .getAllByRole("link", { hidden: true })
      .map((link) => [link.textContent!.replace("✓", ""), link.getAttribute("href")]);

  test("«Todos» y los técnicos en el orden de la API, conservando estado y búsqueda sin página", async () => {
    mockApi(many(120));
    await renderList({ estado: "asignadas", buscar: "hotel", page: "2" });
    const query = `${BASE}?estado=asignadas&buscar=hotel`;
    expect(options()).toEqual([
      ["Todos", query],
      ["Ana Técnica", `${query}&tecnico=${ANA.id}`],
      ["Luis Frío", `${query}&tecnico=${LUIS.id}`],
    ]);
  });

  test("sin ?tecnico= dice «Todos» y lo marca", async () => {
    mockApi(many(1));
    await renderList();
    expect(trigger().textContent).toBe("Técnico: Todos");
    expect(technicianNav().getByRole("link", { current: "page", hidden: true }).textContent).toContain("Todos");
  });

  test("con ?tecnico= muestra su nombre y lo marca", async () => {
    mockApi(many(1));
    await renderList({ tecnico: LUIS.id });
    expect(trigger().textContent).toBe("Técnico: Luis Frío");
    await userEvent.click(trigger());
    expect(technicianNav().getByRole("link", { name: "Luis Frío" }).getAttribute("aria-current")).toBe("page");
    expect(technicianNav().getAllByRole("link", { current: "page" })).toHaveLength(1);
  });

  test("un técnico que ya no está en la lista sale como no disponible; «Todos» permite salir", async () => {
    mockApi();
    await renderList({ tecnico: GONE_ID });
    expect(trigger().textContent).toBe(`Técnico: ${es.WorkOrders.manager.technician.unavailable}`);
    expect(technicianNav().queryByRole("link", { current: "page", hidden: true })).toBeNull();
    expect(options()[0]).toEqual(["Todos", `${BASE}?estado=todas`]);
  });

  test("teclado: Enter abre, Tab recorre y Esc cierra y devuelve el foco", async () => {
    mockApi(many(1));
    await renderList();
    expect(technicianNav().queryAllByRole("link")).toHaveLength(0);
    trigger().focus();
    await userEvent.keyboard("{Enter}");
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    await userEvent.tab();
    expect(document.activeElement).toBe(technicianNav().getByRole("link", { name: "Todos" }));
    await userEvent.keyboard("{Escape}");
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger());
  });

  test("botón y opciones son táctiles (44 px)", async () => {
    mockApi(many(1));
    await renderList();
    await userEvent.click(trigger());
    for (const element of [trigger(), ...technicianNav().getAllByRole("link")]) {
      expect(element.classList.contains("touch-target")).toBe(true);
    }
  });

  test("si /technicians falla, la página lanza", async () => {
    mockApi();
    server.use(http.get(`${API}/technicians`, () => HttpResponse.json({}, { status: 500 })));
    await expect(renderList()).rejects.toThrow("api_error_500");
  });
});

describe("quitar filtros y estado vacío", () => {
  test("sin filtros no hay «Quitar filtros»", async () => {
    mockApi(many(1));
    await renderList({ estado: "todas" });
    expect(clearLinks()).toHaveLength(0);
  });

  test.each([{ buscar: "hotel" }, { tecnico: ANA.id }])(
    "con %o hay un solo «Quitar filtros», que conserva el estado",
    async (params) => {
      mockApi(many(1, { assigned_technician_id: ANA.id }));
      await renderList({ estado: "asignadas", ...params });
      expect(hrefs(clearLinks())).toEqual([`${BASE}?estado=asignadas`]);
      expect(clearLinks()[0]!.classList.contains("touch-target")).toBe(true);
    },
  );

  test("sin resultados con filtros: «No hay OT con estos filtros» y un solo enlace", async () => {
    mockApi(many(1));
    await renderList({ buscar: "zzzz" });
    expect(screen.getByText(es.WorkOrders.manager.emptyFiltered)).toBeTruthy();
    expect(screen.queryByText(es.WorkOrders.manager.empty)).toBeNull();
    expect(hrefs(clearLinks())).toEqual([`${BASE}?estado=todas`]);
  });

  test("sin resultados y sin filtros se mantiene el mensaje de siempre", async () => {
    mockApi();
    await renderList();
    expect(screen.getByText(es.WorkOrders.manager.empty)).toBeTruthy();
    expect(screen.queryByText(es.WorkOrders.manager.emptyFiltered)).toBeNull();
  });

  test("con filtros, el lector de pantalla recibe el número de resultados", async () => {
    mockApi(many(2));
    await renderList({ buscar: "hotel" });
    expect(screen.getByRole("status").textContent).toBe("2 OT encontradas");
  });

  test("sin filtros la región de resultados existe pero está vacía", async () => {
    mockApi(many(2));
    await renderList();
    expect(screen.getByRole("status").textContent).toBe("");
  });

  test("en inglés, los mismos parámetros y textos del catálogo inglés", async () => {
    mockApi();
    await renderList({ buscar: "zzzz" }, "en");
    const en = catalogs.en.WorkOrders.manager;
    expect(en.emptyFiltered).toBe("No work orders match these filters");
    expect(screen.getByText(en.emptyFiltered)).toBeTruthy();
    expect(screen.getByRole("searchbox", { name: "Search by work order number or customer" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Search" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Technician: All" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Clear filters" })).toBeTruthy();
  });
});

describe("textos en español", () => {
  test("son los pedidos", () => {
    expect(es.WorkOrders.manager.search.label).toBe("Buscar por Nº de OT o cliente");
    expect(es.WorkOrders.manager.search.submit).toBe("Buscar");
    expect(es.WorkOrders.manager.technicianFilter.all).toBe("Todos");
    expect(es.WorkOrders.manager.clearFilters).toBe("Quitar filtros");
    expect(es.WorkOrders.manager.emptyFiltered).toBe("No hay OT con estos filtros");
  });
});
