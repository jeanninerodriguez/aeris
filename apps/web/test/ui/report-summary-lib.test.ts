import { describe, expect, test } from "vitest";
import { showsReportSummary } from "@/lib/report-summary";

// S7-B fase 1 (rojo). Contrato nuevo:
// - src/lib/report-summary.ts: showsReportSummary(status, unlockedBlocks).
// - El formato de fecha y hora de la conformidad vive ahora en src/lib/format-date.ts (A5) y se prueba
//   en format-date.test.ts.
// La subsanación no es un estado: T10 (request-fix) devuelve la OT a in_progress con
// unlocked_blocks no vacío. Se interpreta así.

describe("showsReportSummary", () => {
  test("pendiente de aprobación y finalizada: se muestra", () => {
    expect(showsReportSummary("pending_approval", [])).toBe(true);
    expect(showsReportSummary("completed", [])).toBe(true);
  });

  test("en ejecución con bloques desbloqueados (subsanación): se muestra", () => {
    expect(showsReportSummary("in_progress", ["photos"])).toBe(true);
  });

  test("en ejecución sin bloques desbloqueados (aún no enviada): no se muestra", () => {
    expect(showsReportSummary("in_progress", [])).toBe(false);
  });

  test.each(["pending", "assigned", "cancelled"] as const)("%s: no se muestra", (status) => {
    expect(showsReportSummary(status, [])).toBe(false);
  });
});
