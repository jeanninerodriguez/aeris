import type { WorkOrderDetail } from "@aeris/api-client/model";

// El resumen del parte se muestra al gerente cuando hay algo que revisar: pendiente de aprobación,
// finalizada o en subsanación. La subsanación no es un estado: la OT vuelve a «in_progress» con
// bloques desbloqueados (T10), y eso es lo que se detecta.
export function showsReportSummary(status: WorkOrderDetail["status"], unlockedBlocks: readonly string[]): boolean {
  if (status === "pending_approval" || status === "completed") return true;
  return status === "in_progress" && unlockedBlocks.length > 0;
}
