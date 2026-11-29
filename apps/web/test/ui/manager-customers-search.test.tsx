import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { CustomerOut } from "@aeris/api-client/model";
import { server } from "./server";
import { catalogs, renderIntl } from "./helpers/intl";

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

import CustomersPage from "@/app/(app)/manager/customers/page";
import {
  customerListUrl,
  parseCustomerSearch,
  readCustomerFilters,
  toCustomerApiFilters,
} from "@/lib/manager-customers-search";

const API = "http://api.test/api/v1";
const BASE = "/manager/customers";
const SEARCH_LABEL = "Buscar por nombre o NIF";
const INVALID = "Escribe entre 2 y 100 caracteres del nombre o del NIF.";
const TYPE_NAV = "Filtrar por tipo";
const CLEAR = "Quitar filtros";
const EMPTY_FILTERED = "No hay clientes con estos filtros";
const EMPTY = "Todavía no hay clientes. Crea el primero.";

beforeEach(() => {
  vi.stubEnv("API_URL", "http://api.test");
  push.mockReset();
});

type Params = { page?: string; buscar?: string | string[]; tipo?: string | string[] };

const many = (n: number, over: Partial<CustomerOut> = {}): CustomerOut[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `c-${over.type ?? "company"}-${i}`,
    type: "company",
    name: "Hotel Mar",
    tax_id: "B12345678",
    contact_name: null,
    contact_phone: null,
    contact_email: null,
    report_language: "es",
    created_at: "2026-07-01T08:00:00Z",
    updated_at: "2026-07-01T08:00:00Z",
    ...over,
  }));

// API simulada con los filtros de la real. Guarda la consulta de cada petición al listado.
function mockApi(items: CustomerOut[] = []) {
  const queries: URLSearchParams[] = [];
  server.use(
    http.get(`${API}/customers`, ({ request }) => {
      const query = new URL(request.url).searchParams;
      queries.push(query);
      const q = query.get("q")?.toLowerCase();
      const type = query.get("type");
      const limit = Number(query.get("limit"));
      const offset = Number(query.get("offset") ?? 0);
      const matching = items.filter(
        (item) =>
          (q === undefined || `${item.name} ${item.tax_id}`.toLowerCase().includes(q)) &&
          (type === null || item.type === type),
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

const page = (params: Params) => CustomersPage({ searchParams: Promise.resolve(params) });

async function renderList(params: Params = {}, current: "es" | "en" = "es") {
  return renderIntl(await page(params), current);
}

const searchBox = () => screen.getByRole("searchbox", { name: SEARCH_LABEL }) as HTMLInputElement;
const searchButton = () => screen.getByRole("button", { name: "Buscar" });
const typeNav = () => within(screen.getByRole("navigation", { name: TYPE_NAV }));
const trigger = () => typeNav().getByRole("button");
const typeOptions = () =>
  typeNav()
    .getAllByRole("link", { hidden: true })
    .map((link) => [link.textContent!.replace("✓", ""), link.getAttribute("href")]);
const clearLinks = (name = CLEAR) => screen.queryAllByRole("link", { name });
const hrefs = (links: HTMLElement[]) => links.map((link) => link.getAttribute("href"));

describe("regla del cuadro de búsqueda", () => {
  test.each([
    ["Ño", "Ño"],
    ["  Hotel Mar  ", "Hotel Mar"],
    ["B12345678", "B12345678"],
    // %, _ y \ son texto para la API.
    ["100%", "100%"],
    // No hay número de OT aquí: el prefijo y la almohadilla se buscan tal cual.
    ["OT", "OT"],
    ["a".repeat(100), "a".repeat(100)],
    // La API cuenta caracteres, no unidades UTF-16.
    ["😀".repeat(100), "😀".repeat(100)],
  ])("«%s» se busca", (text, value) => {
    expect(parseCustomerSearch(text)).toEqual({ kind: "valid", value });
  });

  test.each(["", "   ", " \t\n "])("vacío «%s»: no hay búsqueda", (text) => {
    expect(parseCustomerSearch(text)).toEqual({ kind: "empty" });
  });

  test.each([
    "a",
    " é ",
    // Un solo carácter aunque en UTF-16 ocupe dos unidades.
    "😀",
    "a".repeat(101),
    // La API rechaza el NUL; el resto de controles tampoco se envían.
    "Hot\u0000el",
    "a\u0085",
  ])("«%s» no se puede buscar", (text) => {
    expect(parseCustomerSearch(text)).toEqual({ kind: "invalid" });
  });
});

describe("lectura y escritura de la URL", () => {
  test("sin parámetros no hay filtros ni nada que enviar a la API", () => {
    const filters = readCustomerFilters({});
    expect(filters).toEqual({ searchText: "", search: { kind: "empty" }, type: null });
    expect(toCustomerApiFilters(filters)).toStrictEqual({});
  });

  test.each([
    ["empresa", "company"],
    ["particular", "individual"],
  ])("?tipo=%s es type=%s, con ?buscar= recortado como q", (tipo, type) => {
    const filters = readCustomerFilters({ buscar: "  Hotel ", tipo });
    expect(filters.searchText).toBe("Hotel");
    expect(toCustomerApiFilters(filters)).toStrictEqual({ q: "Hotel", type });
  });

  test.each([
    { buscar: "", tipo: "" },
    { buscar: "   " },
    { buscar: "a" },
    { buscar: "a".repeat(101) },
    { buscar: "Hot\u0000el" },
    { buscar: ["Hotel", "Mar"], tipo: ["empresa", "particular"] },
    // Valores de la API, mayúsculas o claves heredadas de Object no son valores de la URL.
    { tipo: "company" },
    { tipo: "Empresa" },
    { tipo: "todos" },
    { tipo: "null" },
    { tipo: "toString" },
    { tipo: "__proto__" },
  ])("%o no envía nada a la API", (params) => {
    expect(toCustomerApiFilters(readCustomerFilters(params))).toStrictEqual({});
  });

  test("customerListUrl escribe buscar, tipo y page en ese orden", () => {
    const filters = readCustomerFilters({ buscar: "Hotel Mar & Co", tipo: "particular" });
    expect(customerListUrl(filters, 2)).toBe(`${BASE}?buscar=Hotel+Mar+%26+Co&tipo=particular&page=2`);
  });

  test("customerListUrl omite la página 1 y lo que no es válido, sin «?» sobrante", () => {
    expect(customerListUrl(readCustomerFilters({ buscar: "a", tipo: "zzz" }), 1)).toBe(BASE);
  });
});

describe("la página envía los filtros a la API", () => {
  const noEmptyValues = (query: URLSearchParams) => {
    for (const value of query.values()) expect(["", "null", "undefined"]).not.toContain(value);
  };

  test("con búsqueda y tipo van q y type, junto a limit y offset", async () => {
    const queries = mockApi(many(1));
    await renderList({ buscar: " hotel ", tipo: "empresa" });
    expect(queries.map((query) => Object.fromEntries(query))).toEqual([
      { q: "hotel", type: "company", limit: "50", offset: "0" },
    ]);
  });

  test.each<[Params, string[]]>([
    [{}, []],
    [{ buscar: "hotel" }, ["q"]],
    [{ tipo: "particular" }, ["type"]],
    [{ buscar: "", tipo: "" }, []],
    [{ buscar: "a", tipo: "zzz" }, []],
    [{ buscar: "Hot\u0000el", tipo: "company" }, []],
    [{ buscar: "a".repeat(101) }, []],
  ])("%o solo envía las claves con valor", async (params, extra) => {
    const queries = mockApi(many(1));
    await renderList(params);
    expect(queries).toHaveLength(1);
    expect([...queries[0]!.keys()].sort()).toEqual([...extra, "limit", "offset"].sort());
    noEmptyValues(queries[0]!);
  });

  test("la segunda página lleva los filtros y su offset", async () => {
    const queries = mockApi(many(120));
    await renderList({ buscar: "hotel", page: "2" });
    expect(Object.fromEntries(queries[0]!)).toEqual({ q: "hotel", limit: "50", offset: "50" });
  });

  test("si la API falla, la página lanza", async () => {
    server.use(http.get(`${API}/customers`, () => HttpResponse.json({}, { status: 500 })));
    await expect(renderList({ buscar: "hotel" })).rejects.toThrow("api_error_500");
  });
});

describe("paginación con filtros", () => {
  const pager = () => within(screen.getByRole("navigation", { name: catalogs.es.Pagination.label }));
  const href = (name: string) => pager().getByRole("link", { name }).getAttribute("href");

  test("anterior y siguiente conservan búsqueda y tipo", async () => {
    mockApi(many(120));
    await renderList({ buscar: "hotel", tipo: "empresa", page: "2" });
    expect(href(catalogs.es.Pagination.previous)).toBe(`${BASE}?buscar=hotel&tipo=empresa`);
    expect(href(catalogs.es.Pagination.next)).toBe(`${BASE}?buscar=hotel&tipo=empresa&page=3`);
  });

  test("sin filtros la página 1 es la ruta limpia", async () => {
    mockApi(many(120));
    await renderList({ page: "2" });
    expect(href(catalogs.es.Pagination.previous)).toBe(BASE);
    expect(href(catalogs.es.Pagination.next)).toBe(`${BASE}?page=3`);
  });

  test("las páginas se cuentan sobre el total filtrado", async () => {
    mockApi([...many(60), ...many(60, { type: "individual" })]);
    await renderList({ tipo: "particular" });
    expect(pager().getByText("Página 1 de 2")).toBeTruthy();
  });

  test("una página pasada de la última redirige conservando los filtros", async () => {
    mockApi(many(120));
    await expect(renderList({ buscar: "hotel", tipo: "empresa", page: "9" })).rejects.toThrow(
      new RegExp(`^REDIRECT:${BASE}\\?buscar=hotel&tipo=empresa&page=3$`),
    );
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
    await renderList({ buscar: "B1234" });
    expect(searchBox().value).toBe("B1234");
  });

  test("escribir no navega; Enter sí, a la página 1 y conservando el tipo", async () => {
    mockApi(many(120));
    await renderList({ tipo: "empresa", page: "2" });
    await userEvent.type(searchBox(), "  Hotel Mar ");
    expect(push).not.toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");
    expect(push.mock.calls).toEqual([[`${BASE}?buscar=Hotel+Mar&tipo=empresa`]]);
  });

  test("la lupa envía igual que Enter", async () => {
    mockApi(many(1));
    await renderList();
    await userEvent.type(searchBox(), "B123");
    await userEvent.click(searchButton());
    expect(push.mock.calls).toEqual([[`${BASE}?buscar=B123`]]);
  });

  test.each([
    [{ buscar: "Hotel" }, BASE],
    [{ buscar: "Hotel", tipo: "particular" }, `${BASE}?tipo=particular`],
  ])("vaciar el cuadro y enviar quita la búsqueda (%o)", async (params, url) => {
    await submit("", params);
    expect(push.mock.calls).toEqual([[url]]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test.each(["a", "  b  ", "a".repeat(101)])("«%s» no se envía y avisa bajo el cuadro", async (text) => {
    await submit(text);
    expect(push).not.toHaveBeenCalled();
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe(INVALID);
    expect(searchBox().getAttribute("aria-invalid")).toBe("true");
    expect(searchBox().getAttribute("aria-describedby")).toBe(alert.id);
    expect(document.activeElement).toBe(searchBox());
  });

  test("al volver a escribir se quita el aviso", async () => {
    await submit("a");
    expect(screen.getByRole("alert")).toBeTruthy();
    await userEvent.type(searchBox(), "b");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(searchBox().getAttribute("aria-invalid")).toBeNull();
  });

  test("un ?buscar= no válido se enseña con el aviso, no filtra y no se arrastra", async () => {
    mockApi(many(1));
    await renderList({ buscar: "a" });
    expect(searchBox().value).toBe("a");
    expect(screen.getByRole("alert").textContent).toBe(INVALID);
    expect(clearLinks()).toHaveLength(0);
    for (const [, url] of typeOptions()) expect(url).not.toContain("buscar");
  });

  test("sin JavaScript el formulario GET envía a la lista con el tipo", async () => {
    mockApi(many(1));
    await renderList({ tipo: "particular" });
    const form = screen.getByRole("search") as HTMLFormElement;
    expect(form.getAttribute("action")).toBe(BASE);
    expect(form.getAttribute("method")).toBe("get");
    expect(searchBox().getAttribute("name")).toBe("buscar");
    expect(Array.from(new FormData(form).entries())).toEqual([
      ["buscar", ""],
      ["tipo", "particular"],
    ]);
  });

  test("sin tipo válido el formulario no lleva el campo tipo", async () => {
    mockApi(many(1));
    await renderList({ tipo: "zzz" });
    expect(screen.getByRole("search").querySelector('input[name="tipo"]')).toBeNull();
  });

  test("si cambia la URL, el cuadro muestra el valor nuevo sin volver a montarse", async () => {
    mockApi(many(1));
    const { rerender } = await renderList({ buscar: "Hotel" });
    const before = searchBox();
    rerender(
      <NextIntlClientProvider locale="es" messages={catalogs.es} timeZone="Europe/Madrid">
        {await page({})}
      </NextIntlClientProvider>,
    );
    expect(searchBox()).toBe(before);
    expect(searchBox().value).toBe("");
  });

  test("etiqueta oculta, lupa decorativa con nombre, 44 px y texto de 16 px", async () => {
    mockApi(many(1));
    await renderList();
    const label = screen.getByText(SEARCH_LABEL, { selector: "label" });
    expect(label.classList.contains("sr-only")).toBe(true);
    expect(searchBox().getAttribute("placeholder")).toBe(SEARCH_LABEL);
    expect(searchButton().querySelector('svg[aria-hidden="true"]')).toBeTruthy();
    expect(searchButton().textContent).toBe("");
    for (const element of [searchBox(), searchButton(), trigger()]) {
      expect(element.classList.contains("touch-target")).toBe(true);
    }
    expect(searchBox().classList.contains("text-body")).toBe(true);
    expect(searchBox().classList.contains("h-11")).toBe(true);
    expect(trigger().classList.contains("h-11")).toBe(true);
  });
});

// jsdom no calcula el diseño: se comprueban el orden y las clases que lo fijan.
describe("fila de búsqueda y filtros", () => {
  test("cuadro, Tipo y «Quitar filtros» van en la misma fila y en ese orden", async () => {
    mockApi(many(1));
    await renderList({ tipo: "empresa" });
    const row = screen.getByRole("search").parentElement!;
    expect(Array.from(row.children)).toEqual([
      screen.getByRole("search"),
      screen.getByRole("navigation", { name: TYPE_NAV }),
      clearLinks()[0],
    ]);
    for (const name of ["flex", "flex-col", "md:flex-row", "md:flex-wrap", "lg:flex-nowrap"]) {
      expect(row.classList.contains(name), name).toBe(true);
    }
  });
});

describe("desplegable de tipo", () => {
  test("Todos, Empresa y Particular, conservando la búsqueda y sin página", async () => {
    mockApi(many(120));
    await renderList({ buscar: "hotel", tipo: "empresa", page: "2" });
    expect(typeOptions()).toEqual([
      ["Todos", `${BASE}?buscar=hotel`],
      ["Empresa", `${BASE}?buscar=hotel&tipo=empresa`],
      ["Particular", `${BASE}?buscar=hotel&tipo=particular`],
    ]);
  });

  test.each<[Params, string]>([
    [{}, "Todos"],
    [{ tipo: "empresa" }, "Empresa"],
    [{ tipo: "particular" }, "Particular"],
    [{ tipo: "zzz" }, "Todos"],
  ])("con %o dice «Tipo: %s» y marca solo esa opción", async (params, name) => {
    mockApi([...many(1), ...many(1, { type: "individual" })]);
    await renderList(params);
    expect(trigger().textContent).toBe(`Tipo: ${name}`);
    await userEvent.click(trigger());
    const current = typeNav().getAllByRole("link", { current: "page" });
    expect(current.map((link) => link.textContent!.replace("✓", ""))).toEqual([name]);
  });

  test("teclado: Enter abre, Tab recorre y Esc cierra y devuelve el foco", async () => {
    mockApi(many(1));
    await renderList();
    expect(typeNav().queryAllByRole("link")).toHaveLength(0);
    trigger().focus();
    await userEvent.keyboard("{Enter}");
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    await userEvent.tab();
    expect(document.activeElement).toBe(typeNav().getByRole("link", { name: "Todos" }));
    for (const link of typeNav().getAllByRole("link")) {
      expect(link.classList.contains("touch-target")).toBe(true);
    }
    await userEvent.keyboard("{Escape}");
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger());
  });
});

describe("quitar filtros, estado vacío y anuncio de resultados", () => {
  test("sin filtros no hay «Quitar filtros» y la región de resultados está vacía", async () => {
    mockApi(many(2));
    await renderList();
    expect(screen.getByRole("status").textContent).toBe("");
    expect(clearLinks()).toHaveLength(0);
  });

  test.each<[Params]>([[{ buscar: "hotel" }], [{ tipo: "empresa" }]])(
    "con %o hay un solo «Quitar filtros», a la lista limpia",
    async (params) => {
      mockApi(many(1));
      await renderList(params);
      expect(hrefs(clearLinks())).toEqual([BASE]);
      expect(clearLinks()[0]!.classList.contains("touch-target")).toBe(true);
    },
  );

  test.each([
    [0, "0 clientes encontrados"],
    [1, "1 cliente encontrado"],
    [120, "120 clientes encontrados"],
  ])("con filtros se anuncia el total (%i), no solo la página", async (count, text) => {
    mockApi(many(count));
    await renderList({ buscar: "hotel" });
    expect(screen.getByRole("status").textContent).toBe(text);
  });

  test("la región de resultados es la misma al filtrar: así se anuncia el cambio", async () => {
    mockApi(many(2));
    const { rerender } = await renderList();
    const region = screen.getByRole("status");
    rerender(
      <NextIntlClientProvider locale="es" messages={catalogs.es} timeZone="Europe/Madrid">
        {await page({ buscar: "hotel" })}
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("status")).toBe(region);
    expect(region.textContent).toBe("2 clientes encontrados");
  });

  test("sin resultados con filtros: mensaje propio y un solo «Quitar filtros» junto a él", async () => {
    mockApi(many(1));
    await renderList({ buscar: "zzzz" });
    const message = screen.getByText(EMPTY_FILTERED);
    expect(screen.queryByText(EMPTY)).toBeNull();
    expect(screen.queryByRole("listitem", { name: /Hotel Mar/ })).toBeNull();
    expect(screen.queryByText("Hotel Mar")).toBeNull();
    expect(hrefs(clearLinks())).toEqual([BASE]);
    expect(clearLinks()[0]!.parentElement).toBe(message.parentElement);
  });

  test("sin resultados y sin filtros (o con filtros no válidos) se mantiene el mensaje de siempre", async () => {
    mockApi();
    await renderList({ buscar: "a", tipo: "zzz" });
    expect(screen.getByText(EMPTY)).toBeTruthy();
    expect(screen.queryByText(EMPTY_FILTERED)).toBeNull();
    expect(clearLinks()).toHaveLength(0);
  });

  test("en inglés, los mismos parámetros y textos del catálogo inglés", async () => {
    mockApi();
    await renderList({ buscar: "zzzz" }, "en");
    expect(screen.getByText("No customers match these filters")).toBeTruthy();
    expect(screen.getByRole("searchbox", { name: "Search by name or tax ID" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Search" })).toBeTruthy();
    const nav = within(screen.getByRole("navigation", { name: "Filter by type" }));
    expect(nav.getByRole("button", { name: "Type: All" })).toBeTruthy();
    expect(
      nav.getAllByRole("link", { hidden: true }).map((link) => link.textContent!.replace("✓", "")),
    ).toEqual(["All", "Company", "Individual"]);
    expect(hrefs(clearLinks("Clear filters"))).toEqual([BASE]);
    expect(screen.getByRole("status").textContent).toBe("0 customers found");
  });

  test("en inglés, el aviso del buscador y el singular", async () => {
    mockApi(many(1));
    await renderList({ tipo: "empresa" }, "en");
    expect(screen.getByRole("status").textContent).toBe("1 customer found");
    await userEvent.type(screen.getByRole("searchbox"), "a{Enter}");
    expect(screen.getByRole("alert").textContent).toBe("Enter 2 to 100 characters of the name or tax ID.");
  });
});
