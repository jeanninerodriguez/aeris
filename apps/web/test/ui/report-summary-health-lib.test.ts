import { describe, expect, test } from "vitest";
import type { ChecklistOut } from "@aeris/api-client/model";
import {
  checklistCounts,
  formatMeasurementValue,
  incidentItems,
  measurementsCount,
  shouldCollapseChecklist,
  thermalDelta,
} from "@/lib/report-summary";

// S7-B2 fase 1 (rojo). Contrato nuevo de src/lib/report-summary.ts (funciones puras, sin React):
//
//   type Item = ChecklistOut["items"][number];   // tipo del api-client, no se escribe a mano
//   checklistCounts(items: readonly Item[]): { ok: number; total: number; incidents: number; unanswered: number }
//     - total = ítems aplicables (excluye result "na"); ok = ítems en "ok";
//     - incidents = ítems en "incident"; unanswered = ítems con result null (cuentan en total, no en ok).
//   incidentItems(items: readonly Item[]): Item[]            // solo result "incident", mismo orden
//   measurementsCount(c: Pick<ChecklistOut, "supply_air_temp_c" | "return_air_temp_c" | "air_speed_ms">): number
//     - nº de campos distintos de null (el 0 cuenta como medido).
//   formatMeasurementValue(v: number | null): string | null
//     - coma decimal y 1 decimal, redondeo half-away-from-zero sobre el valor decimal (los datos
//       vienen con 2 decimales de la BD: 8.35 -> "8,4" aunque en binario sea 8.3499…);
//       nunca "-0,0"; null -> null. Sin unidad (la unidad va aparte).
//   thermalDelta(supply: number | null, ret: number | null): string | null
//     - retorno − inyección, formateado igual que formatMeasurementValue; null si falta alguna.
//   shouldCollapseChecklist(items: readonly Item[]): boolean
//     - true solo si hay ítems, 0 incidencias y 0 sin responder (todo OK o «No aplica»).
//       Lista vacía -> false (no hay nada que plegar).

type Item = ChecklistOut["items"][number];
const item = (result: Item["result"], code = "x"): Item => ({
  code,
  label: { es: code, en: code },
  required: true,
  response_type: "ok_incidencia_na",
  result,
  observation: result === "incident" ? "Se ve mal" : null,
});
const items = (...results: Item["result"][]) => results.map((r, i) => item(r, `p${i}`));

describe("checklistCounts", () => {
  test("todo OK", () => {
    expect(checklistCounts(items("ok", "ok", "ok"))).toEqual({ ok: 3, total: 3, incidents: 0, unanswered: 0 });
  });

  test("«No aplica» no entra en el total", () => {
    expect(checklistCounts(items("ok", "na", "ok", "na"))).toEqual({ ok: 2, total: 2, incidents: 0, unanswered: 0 });
  });

  test("con incidencias: cuentan en el total y no en OK", () => {
    expect(checklistCounts(items("ok", "incident", "incident", "na"))).toEqual({
      ok: 1,
      total: 3,
      incidents: 2,
      unanswered: 0,
    });
  });

  test("sin responder (null): cuenta en el total y no es OK", () => {
    expect(checklistCounts(items("ok", null, "incident"))).toEqual({ ok: 1, total: 3, incidents: 1, unanswered: 1 });
  });

  test("lista vacía y todo «No aplica»: ceros", () => {
    expect(checklistCounts([])).toEqual({ ok: 0, total: 0, incidents: 0, unanswered: 0 });
    expect(checklistCounts(items("na", "na"))).toEqual({ ok: 0, total: 0, incidents: 0, unanswered: 0 });
  });
});

describe("incidentItems", () => {
  test("devuelve solo las incidencias, en orden", () => {
    const list = items("ok", "incident", null, "na", "incident");
    expect(incidentItems(list).map((i) => i.code)).toEqual(["p1", "p4"]);
  });

  test("conserva la observación, que puede ser null", () => {
    const withNull: Item = { ...item("incident", "a"), observation: null };
    const withText: Item = { ...item("incident", "b"), observation: "Fuga visible" };
    const out = incidentItems([withNull, withText]);
    expect(out[0].observation).toBeNull();
    expect(out[1].observation).toBe("Fuga visible");
  });

  test("sin incidencias: lista vacía", () => {
    expect(incidentItems(items("ok", "na", null))).toEqual([]);
    expect(incidentItems([])).toEqual([]);
  });
});

describe("measurementsCount", () => {
  const m = (s: number | null, r: number | null, a: number | null) => ({
    supply_air_temp_c: s,
    return_air_temp_c: r,
    air_speed_ms: a,
  });

  test("de 0 a 3", () => {
    expect(measurementsCount(m(null, null, null))).toBe(0);
    expect(measurementsCount(m(12, null, null))).toBe(1);
    expect(measurementsCount(m(12, null, 2.5))).toBe(2);
    expect(measurementsCount(m(12, 24, 2.5))).toBe(3);
  });

  test("el 0 cuenta como medido", () => {
    expect(measurementsCount(m(0, 0, 0))).toBe(3);
  });
});

describe("formatMeasurementValue", () => {
  test.each([
    [12, "12,0"],
    [12.5, "12,5"],
    [24, "24,0"],
    [0, "0,0"],
    [2.25, "2,3"], // half-away: sube
    [2.24, "2,2"],
    [1.15, "1,2"], // en binario 1.1499…: la regla es decimal
    [8.35, "8,4"],
    [-3.04, "-3,0"],
    [-2.25, "-2,3"], // half-away: se aleja de cero
    [-0.04, "0,0"], // nunca «-0,0»
    [100, "100,0"],
  ])("%s -> %s", (value, expected) => {
    expect(formatMeasurementValue(value)).toBe(expected);
  });

  test("null -> null (el componente pinta «—»)", () => {
    expect(formatMeasurementValue(null)).toBeNull();
  });
});

describe("thermalDelta", () => {
  test("retorno − inyección con 1 decimal y coma", () => {
    expect(thermalDelta(12.5, 24)).toBe("11,5");
    expect(thermalDelta(12, 24)).toBe("12,0");
  });

  test("negativo", () => {
    expect(thermalDelta(24, 12.5)).toBe("-11,5");
  });

  test("cero: «0,0», nunca «-0,0»", () => {
    expect(thermalDelta(12, 12)).toBe("0,0");
    expect(thermalDelta(12.04, 12)).toBe("0,0"); // -0.04 redondea a 0
    expect(thermalDelta(0, 0)).toBe("0,0");
  });

  test("errores de coma flotante", () => {
    expect(thermalDelta(0.1 + 0.2, 0.3)).toBe("0,0");
    expect(thermalDelta(0, 0.1 + 0.2)).toBe("0,3");
    expect(thermalDelta(12.1, 24.2)).toBe("12,1");
  });

  test("0 es una medición válida", () => {
    expect(thermalDelta(0, 5)).toBe("5,0");
  });

  test("si falta una (o las dos): null", () => {
    expect(thermalDelta(null, 24)).toBeNull();
    expect(thermalDelta(12, null)).toBeNull();
    expect(thermalDelta(null, null)).toBeNull();
  });
});

describe("shouldCollapseChecklist", () => {
  test("todo OK (con o sin «No aplica»): se pliega", () => {
    expect(shouldCollapseChecklist(items("ok", "ok"))).toBe(true);
    expect(shouldCollapseChecklist(items("ok", "na", "ok"))).toBe(true);
  });

  test("con alguna incidencia: abierto", () => {
    expect(shouldCollapseChecklist(items("ok", "incident"))).toBe(false);
  });

  test("con algún punto sin responder: abierto", () => {
    expect(shouldCollapseChecklist(items("ok", null))).toBe(false);
  });

  test("lista vacía: false (no hay nada que plegar)", () => {
    expect(shouldCollapseChecklist([])).toBe(false);
  });
});
