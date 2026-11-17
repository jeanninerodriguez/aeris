import { ListWorkOrdersApiV1WorkOrdersGetStatus } from "@aeris/api-client/model";
import type { TechnicianOut } from "@aeris/api-client/model";

// Lógica pura del listado y el detalle de OT del gerente (sin Next).

export type WorkOrderStatusFilter = Exclude<ListWorkOrdersApiV1WorkOrdersGetStatus, null>;

// Los estados salen del contrato generado: si la API cambia, esto cambia con ella.
export const WORK_ORDER_STATUSES: readonly WorkOrderStatusFilter[] = Object.values(
  ListWorkOrdersApiV1WorkOrdersGetStatus,
);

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
