import { ListWorkOrdersApiV1WorkOrdersGetStatus } from "@aeris/api-client/model";
import type { TechnicianOut } from "@aeris/api-client/model";
import { PAGE_SIZE } from "./pagination.ts";

// Lógica pura del listado y el detalle de OT del gerente (sin Next).

export type WorkOrderStatusFilter = Exclude<ListWorkOrdersApiV1WorkOrdersGetStatus, null>;

// Los estados salen del contrato generado: si la API cambia, esto cambia con ella.
export const WORK_ORDER_STATUSES: readonly WorkOrderStatusFilter[] = Object.values(
  ListWorkOrdersApiV1WorkOrdersGetStatus,
);

// Orden de los bloques en «Abiertas» y «Todas»: primero lo que espera al gerente. La API solo filtra
// por un estado y ordena por fecha de creación; dentro de cada bloque se respeta ese orden.
export const OPEN_STATUSES = ["pending_approval", "in_progress", "assigned", "pending"] as const;
export const ALL_STATUSES: readonly WorkOrderStatusFilter[] = [...OPEN_STATUSES, "completed", "cancelled"];

export type WorkOrderTotals = Record<WorkOrderStatusFilter, number>;

// Opciones del filtro en el orden en que se pintan. `slug` es el valor de ?estado=, igual en los dos idiomas.
export const WORK_ORDER_FILTERS = [
  { slug: "abiertas", statuses: OPEN_STATUSES },
  { slug: "pendientes", statuses: ["pending"] },
  { slug: "asignadas", statuses: ["assigned"] },
  { slug: "en-ejecucion", statuses: ["in_progress"] },
  { slug: "pendientes-aprobacion", statuses: ["pending_approval"] },
  { slug: "finalizadas", statuses: ["completed"] },
  { slug: "canceladas", statuses: ["cancelled"] },
  { slug: "todas", statuses: ALL_STATUSES },
] as const satisfies readonly { slug: string; statuses: readonly WorkOrderStatusFilter[] }[];

export type WorkOrderFilter = (typeof WORK_ORDER_FILTERS)[number]["slug"];
export const DEFAULT_FILTER: WorkOrderFilter = "abiertas";

// ?estado= → un filtro. Cualquier otra cosa (ausente, desconocido, repetido) es «Abiertas».
export function parseFilter(raw: string | string[] | undefined): WorkOrderFilter {
  return WORK_ORDER_FILTERS.find((filter) => filter.slug === raw)?.slug ?? DEFAULT_FILTER;
}

export function filterStatuses(slug: WorkOrderFilter): readonly WorkOrderStatusFilter[] {
  return WORK_ORDER_FILTERS.find((filter) => filter.slug === slug)!.statuses;
}

export function filterCount(slug: WorkOrderFilter, totals: WorkOrderTotals): number {
  return filterStatuses(slug).reduce((sum, status) => sum + totals[status], 0);
}

// El filtro de un solo estado (para los enlaces antiguos con ?status=).
export function filterForStatus(status: WorkOrderStatusFilter): WorkOrderFilter {
  return WORK_ORDER_FILTERS.find((filter) => filter.statuses.length === 1 && filter.statuses[0] === status)!.slug;
}

// Texto de un estado en la lista (relativo a WorkOrders). Aquí «Pendiente de aprobación» se acorta a
// «Por aprobar», como en el dashboard; el detalle conserva el nombre largo.
export function listStatusKey(status: WorkOrderStatusFilter) {
  return status === "pending_approval" ? ("manager.toApprove" as const) : (`status.${status}` as const);
}

export type PageSegment = { status: WorkOrderStatusFilter; offset: number; limit: number };

// Ve los estados como una sola lista, uno detrás de otro, y devuelve qué tramo de cada uno cae en
// la ventana [offset, offset + limit).
export function pageSegments(
  statuses: readonly WorkOrderStatusFilter[],
  totals: WorkOrderTotals,
  offset: number,
  limit: number = PAGE_SIZE,
): PageSegment[] {
  const segments: PageSegment[] = [];
  let skip = offset;
  let remaining = limit;
  for (const status of statuses) {
    if (remaining === 0) break;
    const count = totals[status];
    if (skip >= count) {
      skip -= count;
      continue;
    }
    const take = Math.min(count - skip, remaining);
    segments.push({ status, offset: skip, limit: take });
    remaining -= take;
    skip = 0;
  }
  return segments;
}

// ?status= → un estado válido o null. Cualquier otra cosa (desconocido, vacío, repetido) se ignora
// y no llega a la API.
export function parseStatusFilter(raw: string | string[] | undefined): WorkOrderStatusFilter | null {
  if (typeof raw !== "string") return null;
  return WORK_ORDER_STATUSES.find((status) => status === raw) ?? null;
}

export type TechnicianLabel = { kind: "none" } | { kind: "unavailable" } | { kind: "found"; name: string };

// Cruza assigned_technician_id con GET /technicians (solo activos). Sin técnico → none; con técnico
// que no aparece (desactivado) → unavailable. Sin textos: la pantalla los traduce.
export function resolveTechnician(id: string | null, technicians: readonly TechnicianOut[]): TechnicianLabel {
  if (id === null) return { kind: "none" };
  const technician = technicians.find((candidate) => candidate.id === id);
  return technician ? { kind: "found", name: technician.name } : { kind: "unavailable" };
}
