// Descarga del Informe de intervención (GET /work-orders/{id}/report). Puro: sin Next ni DOM.

import { workOrderNumber } from "./work-order-number";

export type DownloadError =
  | "unauthorized"
  | "forbidden"
  | "work_order_not_found"
  | "not_found"
  | "integrity"
  | "unavailable"
  | "failed"
  | "offline";

export function showsReportDownload(status: string, hasReport: boolean): boolean {
  return status === "completed" && hasReport;
}

export function reportPath(workOrderId: string): string {
  return `/api/v1/work-orders/${encodeURIComponent(workOrderId)}/report`;
}

// Solo códigos estables; el `message` de la API nunca se enseña.
export function classifyDownloadError(status: number, code: string | undefined): DownloadError {
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 404) return code === "report_not_found" ? "not_found" : "work_order_not_found";
  if (code === "report_integrity_error") return "integrity";
  if (status === 503 || status === 504) return "unavailable";
  return "failed";
}

// El nombre de la cabecera solo se usa si tiene la forma esperada; si no, el número de la OT.
export function reportFileName(disposition: string | null, workOrderId: string): string {
  const named = /^attachment; filename="(informe-[0-9A-F]{8}\.pdf)"$/.exec(disposition ?? "");
  return named?.[1] ?? `informe-${workOrderNumber(workOrderId)}.pdf`;
}
