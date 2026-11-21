import { describe, expect, test } from "vitest";
import { formatSignedAt } from "@/lib/signature";
import { showsReportSummary } from "@/lib/report-summary";

// S7-B fase 1 (rojo). Contrato nuevo:
// - src/lib/report-summary.ts: showsReportSummary(status, unlockedBlocks).
// - src/lib/signature.ts: formatSignedAt(iso, locale), extraído de ClientAcceptanceSection para que
//   técnico y gerente compartan el formato (Europe/Madrid, es-ES / en-GB).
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

describe("formatSignedAt", () => {
  test("verano (UTC+2): 08:30 UTC son las 10:30 en Madrid", () => {
    expect(formatSignedAt("2026-07-14T08:30:00Z", "es")).toMatch(/14 de julio de 2026.*10:30/);
  });

  test("invierno (UTC+1): 08:30 UTC son las 09:30 en Madrid", () => {
    expect(formatSignedAt("2026-01-14T08:30:00Z", "es")).toMatch(/09:30/);
  });

  test("cerca de medianoche cambia de día en Madrid", () => {
    expect(formatSignedAt("2026-07-14T22:30:00Z", "es")).toMatch(/15 de julio de 2026.*00:30/);
  });

  test("inglés con formato británico (día antes que mes)", () => {
    expect(formatSignedAt("2026-07-14T08:30:00Z", "en")).toMatch(/14 July 2026.*10:30/);
  });
});
