import type { TechnicianOut, WorkOrderListItem } from "@aeris/api-client/model";
import { groupKeyFor, madridDate, type WorkOrderGroupKey } from "./my-work-orders";

// Lógica pura del dashboard del gerente (sin Next). `now` se inyecta para probar los bordes de día.

// Las OT abiertas, de menos a más avanzadas. Finalizadas y canceladas no se cargan.
export const DASHBOARD_STATUSES = ["pending", "assigned", "in_progress", "pending_approval"] as const;
export type DashboardStatus = (typeof DASHBOARD_STATUSES)[number];

// Lo que devuelve la carga: filas (pueden repetirse), `total` de la API por estado y si falta alguna.
export type DashboardData = {
  items: WorkOrderListItem[];
  totals: Record<DashboardStatus, number>;
  truncated: boolean;
};

export type DashboardFigures = { open: number; inProgress: number; pendingApproval: number; unassigned: number };
export type AttentionRow = { kind: "ready" | "overdue"; item: WorkOrderListItem };
export type PlanningCounts = Record<WorkOrderGroupKey, number>;
type TechnicianCounts = { assigned: number; inProgress: number; submitted: number };
export type TechnicianRow = TechnicianCounts &
  ({ kind: "technician"; id: string; name: string } | { kind: "unavailable" });

export type Dashboard = {
  today: string;
  figures: DashboardFigures;
  truncated: boolean;
  attention: AttentionRow[];
  // null = hay un estado truncado y el bloque no se puede calcular.
  planning: PlanningCounts | null;
  technicians: TechnicianRow[] | null;
};

// Las cifras salen del `total` de cada estado: son exactas aunque la lista venga truncada.
export function dashboardFigures(totals: DashboardData["totals"]): DashboardFigures {
  return {
    open: DASHBOARD_STATUSES.reduce((sum, status) => sum + totals[status], 0),
    inProgress: totals.in_progress,
    pendingApproval: totals.pending_approval,
    unassigned: totals.pending,
  };
}

function advance(status: WorkOrderListItem["status"]): number {
  return (DASHBOARD_STATUSES as readonly string[]).indexOf(status);
}

// Una OT puede cambiar de estado entre peticiones y llegar dos veces. Se queda la versión con
// `updated_at` más reciente (una subsanación va hacia atrás) y, en empate, el estado más avanzado.
export function dedupeById(items: readonly WorkOrderListItem[]): WorkOrderListItem[] {
  const byId = new Map<string, WorkOrderListItem>();
  for (const item of items) {
    const known = byId.get(item.id);
    const newer =
      known === undefined ? 1 : Date.parse(item.updated_at) - Date.parse(known.updated_at) ||
        advance(item.status) - advance(known.status);
    if (newer > 0) byId.set(item.id, item);
  }
  return [...byId.values()];
}

// «Sin enviar»: incluye las devueltas para subsanar, que vuelven a estar sin enviar.
function isNotSubmitted(status: WorkOrderListItem["status"]): boolean {
  return status === "pending" || status === "assigned" || status === "in_progress";
}

export function isOverdue(item: WorkOrderListItem, today: string): boolean {
  return isNotSubmitted(item.status) && groupKeyFor(item.scheduled_date, today) === "overdue";
}

function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

// Desempate común, para que el orden no dependa del orden de llegada.
function tieBreak(a: WorkOrderListItem, b: WorkOrderListItem): number {
  return Date.parse(a.created_at) - Date.parse(b.created_at) || compareText(a.id, b.id);
}

// Instante de envío; sin él, al final.
function submittedTime(item: WorkOrderListItem): number {
  return item.submitted_at === null ? Number.MAX_SAFE_INTEGER : Date.parse(item.submitted_at);
}

// «Requiere tu atención»: primero las listas para aprobar (la enviada hace más tiempo arriba) y
// después las atrasadas (la fecha más antigua arriba). Sin límite de filas.
export function attentionRows(items: readonly WorkOrderListItem[], today: string): AttentionRow[] {
  const ready = items
    .filter((item) => item.status === "pending_approval")
    .sort((a, b) => submittedTime(a) - submittedTime(b) || tieBreak(a, b));
  const overdue = items
    .filter((item) => isOverdue(item, today))
    .sort((a, b) => compareText(a.scheduled_date!, b.scheduled_date!) || tieBreak(a, b));
  return [
    ...ready.map((item): AttentionRow => ({ kind: "ready", item })),
    ...overdue.map((item): AttentionRow => ({ kind: "overdue", item })),
  ];
}

export function planningCounts(items: readonly WorkOrderListItem[], today: string): PlanningCounts {
  const counts: PlanningCounts = { overdue: 0, today: 0, upcoming: 0, undated: 0 };
  for (const item of items) {
    if (isNotSubmitted(item.status)) counts[groupKeyFor(item.scheduled_date, today)] += 1;
  }
  return counts;
}

const COLUMN: Partial<Record<WorkOrderListItem["status"], keyof TechnicianCounts>> = {
  assigned: "assigned",
  in_progress: "inProgress",
  pending_approval: "submitted",
};

const noCounts = (): TechnicianCounts => ({ assigned: 0, inProgress: 0, submitted: 0 });

// Una fila por técnico activo, en el orden de GET /technicians, aunque esté a cero. Las OT de quien
// no está en la lista (desactivado) se suman en una sola fila final, que solo sale si suma algo.
export function technicianRows(
  items: readonly WorkOrderListItem[],
  technicians: readonly TechnicianOut[],
): TechnicianRow[] {
  const rows = new Map<string, TechnicianCounts>(technicians.map((t) => [t.id, noCounts()]));
  const unavailable = noCounts();
  let hasUnavailable = false;
  for (const item of items) {
    const column = COLUMN[item.status];
    if (column === undefined || item.assigned_technician_id === null) continue;
    const counts = rows.get(item.assigned_technician_id);
    if (counts === undefined) hasUnavailable = true;
    (counts ?? unavailable)[column] += 1;
  }
  const result: TechnicianRow[] = technicians.map(({ id, name }) => ({
    kind: "technician",
    id,
    name,
    ...rows.get(id)!,
  }));
  if (hasUnavailable) result.push({ kind: "unavailable", ...unavailable });
  return result;
}

export function buildDashboard(data: DashboardData, technicians: readonly TechnicianOut[], now: Date): Dashboard {
  const today = madridDate(now);
  const items = dedupeById(data.items);
  return {
    today,
    figures: dashboardFigures(data.totals),
    truncated: data.truncated,
    attention: attentionRows(items, today),
    planning: data.truncated ? null : planningCounts(items, today),
    technicians: data.truncated ? null : technicianRows(items, technicians),
  };
}
