import type { WorkOrderListItem } from "@aeris/api-client/model";
import { formatDate } from "./format-date";
import { offsetFor, PAGE_SIZE } from "./pagination";

// Lógica pura de «Mis OT» (sin Next): agrupa y ordena lo que la API devuelve. `now` se inyecta
// para poder probar los bordes de medianoche.

export type WorkOrderGroupKey = "overdue" | "today" | "upcoming" | "undated";
export type WorkOrderGroup = { key: WorkOrderGroupKey; items: WorkOrderListItem[] };
// `today` es el «hoy» de Madrid con el que se ha agrupado; las tarjetas lo reutilizan para su fecha corta.
export type MyWorkOrders = {
  groups: WorkOrderGroup[];
  pendingApproval: WorkOrderListItem[];
  today: string;
};

const MADRID = "Europe/Madrid";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const madridFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: MADRID,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

// «Hoy» como YYYY-MM-DD en Europe/Madrid, no en la hora del servidor.
export function madridDate(now: Date): string {
  const parts = Object.fromEntries(madridFormat.formatToParts(now).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export type ShortDateLabel =
  | { kind: "today" | "tomorrow" | "yesterday" }
  | { kind: "date"; text: string };

const DAY_MS = 86_400_000;

function utcDay(iso: string): number {
  const [year, month, day] = iso.split("-").map(Number);
  return Date.UTC(year!, month! - 1, day!);
}

// Fecha de la tarjeta (dd/mm/aaaa) a partir de `scheduled_date` y del «hoy» de Madrid (`today`, ya calculado
// por madridDate). Diferencia en días sobre fechas ISO en UTC: no depende de zona ni de cambios de hora.
// Sin textos visibles: la tarjeta traduce `kind` con el catálogo.
export function shortDateLabel(scheduledDate: string | null, today: string): ShortDateLabel | null {
  if (scheduledDate === null || !DATE_RE.test(scheduledDate) || !DATE_RE.test(today)) return null;
  const date = utcDay(scheduledDate);
  if (Number.isNaN(date)) return null;
  const diff = Math.round((date - utcDay(today)) / DAY_MS);
  if (diff === 0) return { kind: "today" };
  if (diff === 1) return { kind: "tomorrow" };
  if (diff === -1) return { kind: "yesterday" };
  return { kind: "date", text: formatDate(scheduledDate) };
}

// D195: Hoy → Atrasadas → Próximas → Sin fecha. Sin ordenar por criticidad dentro del grupo (E4).
const GROUP_ORDER: readonly WorkOrderGroupKey[] = ["today", "overdue", "upcoming", "undated"];

// Reparto de una fecha programada respecto al «hoy» de Madrid. Lo usa también el dashboard del gerente.
export function groupKeyFor(scheduledDate: string | null, today: string): WorkOrderGroupKey {
  if (scheduledDate === null || !DATE_RE.test(scheduledDate)) return "undated";
  // Fechas ISO sin hora: la comparación de texto es la comparación de fechas.
  if (scheduledDate < today) return "overdue";
  return scheduledDate === today ? "today" : "upcoming";
}

// Asignada y En ejecución van a los grupos por fecha (En ejecución primero, luego el orden recibido).
// Pendiente de aprobación va aparte. El resto de estados y las OT de otros técnicos no salen.
export function groupMyWorkOrders(items: readonly WorkOrderListItem[], userId: string, now: Date): MyWorkOrders {
  const today = madridDate(now);
  const buckets: Record<WorkOrderGroupKey, { running: WorkOrderListItem[]; assigned: WorkOrderListItem[] }> = {
    overdue: { running: [], assigned: [] },
    today: { running: [], assigned: [] },
    upcoming: { running: [], assigned: [] },
    undated: { running: [], assigned: [] },
  };
  const pendingApproval: WorkOrderListItem[] = [];

  for (const item of items) {
    if (item.assigned_technician_id !== userId) continue;
    if (item.status === "pending_approval") {
      pendingApproval.push(item);
    } else if (item.status === "in_progress" || item.status === "assigned") {
      const bucket = buckets[groupKeyFor(item.scheduled_date, today)];
      (item.status === "in_progress" ? bucket.running : bucket.assigned).push(item);
    }
  }

  const groups = GROUP_ORDER.map((key) => ({
    key,
    items: [...buckets[key].running, ...buckets[key].assigned],
  })).filter((group) => group.items.length > 0);
  return { groups, pendingApproval, today };
}

// El botón «Iniciar intervención» solo existe para el técnico asignado y con la OT asignada. La API
// vuelve a comprobarlo: esto solo evita mostrar un botón que no se puede usar.
export function canStartWorkOrder(
  workOrder: Pick<WorkOrderListItem, "status" | "assigned_technician_id">,
  userId: string,
): boolean {
  return workOrder.status === "assigned" && workOrder.assigned_technician_id === userId;
}

// Paginación en memoria (Pendiente de aprobación), con el mismo tamaño de página que S2.
export function pageSlice<T>(items: readonly T[], page: number): T[] {
  const start = offsetFor(page);
  return items.slice(start, start + PAGE_SIZE);
}

type Tone = "ok" | "aviso" | "alerta" | "info" | "neutro";

// Tono del StatusBadge por estado (colores funcionales del Manual de marca; siempre con su palabra).
export function statusTone(status: WorkOrderListItem["status"]): Tone {
  switch (status) {
    case "assigned":
    case "in_progress":
      return "info";
    case "pending_approval":
      return "aviso";
    case "completed":
      return "ok";
    default:
      return "neutro";
  }
}
