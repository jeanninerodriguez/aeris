import type { ChecklistOut, WorkOrderDetail } from "@aeris/api-client/model";

// El resumen del parte se muestra al gerente cuando hay algo que revisar: pendiente de aprobación,
// finalizada o en subsanación. La subsanación no es un estado: la OT vuelve a «in_progress» con
// bloques desbloqueados (T10), y eso es lo que se detecta.
export function showsReportSummary(status: WorkOrderDetail["status"], unlockedBlocks: readonly string[]): boolean {
  if (status === "pending_approval" || status === "completed") return true;
  return status === "in_progress" && unlockedBlocks.length > 0;
}

type ChecklistItem = ChecklistOut["items"][number];

export type ChecklistCounts = { ok: number; total: number; incidents: number; unanswered: number };

// Contadores del checklist: el total son los puntos aplicables («No aplica» no cuenta) y los
// puntos sin responder cuentan en el total pero no como OK.
export function checklistCounts(items: readonly ChecklistItem[]): ChecklistCounts {
  const counts: ChecklistCounts = { ok: 0, total: 0, incidents: 0, unanswered: 0 };
  for (const item of items) {
    if (item.result === "na") continue;
    counts.total += 1;
    if (item.result === "ok") counts.ok += 1;
    else if (item.result === "incident") counts.incidents += 1;
    else counts.unanswered += 1;
  }
  return counts;
}

export function incidentItems(items: readonly ChecklistItem[]): ChecklistItem[] {
  return items.filter((item) => item.result === "incident");
}

export function measurementsCount(
  checklist: Pick<ChecklistOut, "supply_air_temp_c" | "return_air_temp_c" | "air_speed_ms">,
): number {
  const values = [checklist.supply_air_temp_c, checklist.return_air_temp_c, checklist.air_speed_ms];
  return values.filter((value) => value !== null && value !== undefined).length;
}

// Aritmética decimal sobre enteros escalados (6 decimales): se parte de la representación
// decimal más corta del número, no de su valor binario, para que 8.35 sea 8,35 y no 8,3499…
const SCALE_DIGITS = 6;
const SCALE = 10 ** SCALE_DIGITS;

function toScaled(value: number): number {
  let text = String(Math.abs(value));
  if (/e/i.test(text)) text = Math.abs(value).toFixed(SCALE_DIGITS + 2);
  const [intPart, fracPart = ""] = text.split(".");
  const padded = `${fracPart}0000000`.slice(0, SCALE_DIGITS + 1);
  const frac = Number(padded.slice(0, SCALE_DIGITS)) + (Number(padded[SCALE_DIGITS]) >= 5 ? 1 : 0);
  const scaled = Number(intPart) * SCALE + frac;
  return value < 0 ? -scaled : scaled;
}

// Escalado -> texto con 1 decimal y coma; redondeo half-away-from-zero; nunca «-0,0».
function formatScaledOneDecimal(scaled: number): string {
  const tenths = Math.floor((Math.abs(scaled) + SCALE / 20) / (SCALE / 10));
  const sign = scaled < 0 && tenths !== 0 ? "-" : "";
  return `${sign}${Math.floor(tenths / 10)},${tenths % 10}`;
}

export function formatMeasurementValue(value: number | null): string | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  return formatScaledOneDecimal(toScaled(value));
}

// Salto térmico: retorno − inyección; null si falta alguna de las dos.
export function thermalDelta(supply: number | null, ret: number | null): string | null {
  if (supply === null || supply === undefined || ret === null || ret === undefined) return null;
  if (!Number.isFinite(supply) || !Number.isFinite(ret)) return null;
  return formatScaledOneDecimal(toScaled(ret) - toScaled(supply));
}

// Se pliega solo si hay puntos y todos están resueltos (OK o «No aplica»): lo pendiente o con
// incidencia no se esconde.
export function shouldCollapseChecklist(items: readonly ChecklistItem[]): boolean {
  if (items.length === 0) return false;
  const { incidents, unanswered } = checklistCounts(items);
  return incidents === 0 && unanswered === 0;
}
