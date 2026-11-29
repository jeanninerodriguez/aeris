import type { ListCustomersApiV1CustomersGetParams } from "@aeris/api-client/model";
import { isSearchableText } from "./search-text.ts";

// Búsqueda y filtro por tipo de la lista de clientes del gerente. Puro: sin Next ni DOM.

export const CUSTOMERS_PATH = "/manager/customers";

export type CustomerType = NonNullable<ListCustomersApiV1CustomersGetParams["type"]>;

// Valor de ?tipo= (igual en los dos idiomas) de cada tipo de la API, en el orden en que se pintan.
export const TYPE_SLUGS = { company: "empresa", individual: "particular" } as const satisfies Record<
  CustomerType,
  string
>;
export const CUSTOMER_TYPES = Object.keys(TYPE_SLUGS) as CustomerType[];

export type CustomerSearch = { kind: "empty" } | { kind: "invalid" } | { kind: "valid"; value: string };

// searchText: lo escrito, recortado (se pinta en el cuadro aunque no se pueda buscar).
export type CustomerFilters = { searchText: string; search: CustomerSearch; type: CustomerType | null };

export type CustomerApiFilters = { q?: string; type?: CustomerType };

export function parseCustomerSearch(text: string): CustomerSearch {
  const value = text.trim();
  if (value === "") return { kind: "empty" };
  return isSearchableText(value) ? { kind: "valid", value } : { kind: "invalid" };
}

type RawFilters = { buscar?: string | string[]; tipo?: string | string[] };

// ?buscar= y ?tipo= → filtros. Lo repetido y un tipo desconocido se ignoran.
export function readCustomerFilters({ buscar, tipo }: RawFilters): CustomerFilters {
  const searchText = typeof buscar === "string" ? buscar.trim() : "";
  return {
    searchText,
    search: parseCustomerSearch(searchText),
    type: CUSTOMER_TYPES.find((type) => TYPE_SLUGS[type] === tipo) ?? null,
  };
}

// Solo las claves con valor: el cliente generado enviaría un null como el texto «null».
export function toCustomerApiFilters({ search, type }: CustomerFilters): CustomerApiFilters {
  const out: CustomerApiFilters = {};
  if (search.kind === "valid") out.q = search.value;
  if (type !== null) out.type = type;
  return out;
}

export function hasCustomerFilters(filters: CustomerFilters): boolean {
  return Object.keys(toCustomerApiFilters(filters)).length > 0;
}

// Parámetros de la lista en la URL. Una búsqueda que no se envía tampoco se arrastra en los enlaces.
export function customerListQuery({ search, type }: CustomerFilters): Record<string, string> {
  const query: Record<string, string> = {};
  if (search.kind === "valid") query.buscar = search.value;
  if (type !== null) query.tipo = TYPE_SLUGS[type];
  return query;
}

// Sin `page` es la página 1: así se enlaza al cambiar cualquier filtro.
export function customerListUrl(filters: CustomerFilters, page = 1): string {
  const params = new URLSearchParams(customerListQuery(filters));
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `${CUSTOMERS_PATH}?${query}` : CUSTOMERS_PATH;
}
