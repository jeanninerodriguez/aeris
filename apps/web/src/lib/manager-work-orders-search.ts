import { isUuid } from "./api-request.ts";
import type { WorkOrderFilter } from "./manager-work-orders.ts";

// Búsqueda y filtro por técnico de la lista de OT del gerente. Puro: sin Next ni DOM.

export const LIST_PATH = "/manager/work-orders";

export type Search =
  | { kind: "empty" }
  | { kind: "invalid" }
  | { kind: "number"; value: string }
  | { kind: "customer"; value: string };

// searchText: lo escrito, recortado (se pinta en el cuadro aunque no se pueda buscar).
export type ListFilters = { searchText: string; search: Search; technicianId: string | null };

export type ApiFilters = { number?: string; customer?: string; technician_id?: string };

export const NO_FILTERS: ListFilters = { searchText: "", search: { kind: "empty" }, technicianId: null };

const NUMBER_PREFIX = /^(?:ot-?|#)/i;
const NUMBER_SHAPE = /^[0-9a-f]{1,8}$/i;
// La API los rechaza (NUL) o los recorta de otra forma que el navegador (daría 422).
const CONTROL_CHARS = /\p{Cc}/u;

// Un número de OT lleva al menos un dígito: «CAFE» es un cliente. El prefijo «OT», «OT-» o «#» solo
// se quita para leer el número; el nombre del cliente se busca entero («Otero» no es «ero»).
export function parseSearch(text: string): Search {
  const value = text.trim();
  if (value === "") return { kind: "empty" };
  if (CONTROL_CHARS.test(value)) return { kind: "invalid" };
  const rest = value.replace(NUMBER_PREFIX, "").trim();
  if (rest === "") return { kind: "invalid" };
  if (NUMBER_SHAPE.test(rest) && /\d/.test(rest)) return { kind: "number", value: rest.toUpperCase() };
  // La API cuenta caracteres, no unidades UTF-16.
  const length = [...value].length;
  return length >= 2 && length <= 100 ? { kind: "customer", value } : { kind: "invalid" };
}

type RawFilters = { buscar?: string | string[]; tecnico?: string | string[] };

// ?buscar= y ?tecnico= → filtros. Lo repetido y un técnico que no es UUID se ignoran.
export function readListFilters({ buscar, tecnico }: RawFilters): ListFilters {
  const searchText = typeof buscar === "string" ? buscar.trim() : "";
  return { searchText, search: parseSearch(searchText), technicianId: isUuid(tecnico) ? tecnico : null };
}

// Solo las claves con valor: el cliente generado enviaría un null como el texto «null».
export function toApiFilters({ search, technicianId }: ListFilters): ApiFilters {
  const out: ApiFilters = {};
  if (search.kind === "number") out.number = search.value;
  if (search.kind === "customer") out.customer = search.value;
  if (technicianId !== null) out.technician_id = technicianId;
  return out;
}

export function hasFilters(filters: ListFilters): boolean {
  return Object.keys(toApiFilters(filters)).length > 0;
}

// Parámetros de la lista en la URL. Una búsqueda que no se envía tampoco se arrastra en los enlaces.
export function listQuery(estado: WorkOrderFilter, filters: ListFilters): Record<string, string> {
  const query: Record<string, string> = { estado };
  const { search, searchText, technicianId } = filters;
  if (search.kind === "number" || search.kind === "customer") query.buscar = searchText;
  if (technicianId !== null) query.tecnico = technicianId;
  return query;
}

// Sin `page` es la página 1: así se enlaza al cambiar cualquier filtro.
export function listUrl(estado: WorkOrderFilter, filters: ListFilters, page = 1): string {
  const query = new URLSearchParams(listQuery(estado, filters));
  if (page > 1) query.set("page", String(page));
  return `${LIST_PATH}?${query}`;
}
