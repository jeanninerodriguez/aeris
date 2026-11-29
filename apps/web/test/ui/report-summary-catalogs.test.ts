import { describe, expect, test } from "vitest";
import { catalogs } from "./helpers/intl";

// S7-B fase 1 (rojo). Namespace nuevo «ReportSummary» en es y en, mismas claves, textos exactos
// del español y sin términos prohibidos.

const FORBIDDEN = /firma\s+(digital|electr[oó]nica)|(digital|electronic)\s+signature|e-?signature/i;
type Node = Record<string, unknown>;
const ns = (l: "es" | "en") => (catalogs[l] as Node).ReportSummary as Record<string, string> | undefined;

function keys(value: unknown, path = ""): string[] {
  if (typeof value === "string") return [path];
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) => keys(v, path ? `${path}.${k}` : k));
  }
  return [];
}

describe("catálogo ReportSummary", () => {
  test("existe en es y en con las mismas claves", () => {
    expect(keys(ns("es")).length).toBeGreaterThanOrEqual(3);
    expect(keys(ns("en")).sort()).toEqual(keys(ns("es")).sort());
  });

  test("textos exactos en español", () => {
    const es = ns("es");
    expect(es?.title).toBe("Resumen del parte");
    expect(es?.noChecklist).toBe("Sin checklist");
    expect(es?.noSignature).toBe("Sin conformidad del cliente");
  });

  test("el inglés está traducido y es británico", () => {
    const en = ns("en");
    expect(en?.title).toBe("Report summary");
    for (const key of ["noChecklist", "noSignature"]) {
      expect(en?.[key]).toBeTruthy();
      expect(en?.[key]).not.toBe(ns("es")?.[key]);
    }
  });

  test("ningún texto con «firma digital» ni «firma electrónica» (ni equivalentes en inglés)", () => {
    for (const l of ["es", "en"] as const) {
      for (const k of keys(ns(l))) {
        const text = k.split(".").reduce<unknown>((n, p) => (n as Node)[p], ns(l));
        expect(String(text)).not.toMatch(FORBIDDEN);
      }
    }
  });
});

// S7-B2 fase 1 (rojo). Claves nuevas del panel de salud (decisión: nombres en inglés, textos en
// tono «Aliado de Taller»: tuteo, frases cortas, sin jerga; nunca «firma digital» ni «automático»).
// Textos que cambian entre idiomas (es ≠ en); en las que coinciden (Checklist, «{ok}/{total} OK») solo hay paridad.
const NEW_TRANSLATED = {
  healthLabel: ["Estado del parte", "Report status"],
  cardIncidents: ["Incidencias", "Issues"],
  cardMeasurements: ["Mediciones", "Measurements"],
  cardAcceptance: ["Conformidad", "Acceptance"],
  acceptanceSigned: ["Firmada", "Signed"],
  acceptanceMissing: ["Sin conformidad", "No acceptance"],
  noIncidents: ["Sin incidencias", "No issues"],
  incidentsTitle: ["Incidencias", "Issues"],
  noObservation: ["Sin observación", "No observation"],
  checklistPoints: ["Puntos del checklist", "Checklist items"],
  deltaTitle: ["Salto térmico (ΔT)", "Temperature difference (ΔT)"],
  deltaHint: ["Retorno menos inyección.", "Return minus supply air."],
  deltaMissing: ["Falta una medición", "A measurement is missing"],
} as const;
const NEW_SAME = ["cardChecklist", "checklistCount", "measurementsCount"] as const;
const PLURALS = ["viewPoints"] as const;

describe("catálogo ReportSummary: panel de salud (S7-B2)", () => {
  test("las claves nuevas existen en es y en (paridad)", () => {
    const all = [...Object.keys(NEW_TRANSLATED), ...NEW_SAME, ...PLURALS];
    for (const l of ["es", "en"] as const) {
      for (const k of all) expect(ns(l)?.[k], `${l}.${k}`).toBeTruthy();
    }
    expect(keys(ns("en")).sort()).toEqual(keys(ns("es")).sort());
  });

  test("textos exactos es y en", () => {
    for (const [k, [es, en]] of Object.entries(NEW_TRANSLATED)) {
      expect(ns("es")?.[k], `es.${k}`).toBe(es);
      expect(ns("en")?.[k], `en.${k}`).toBe(en);
      expect(ns("en")?.[k]).not.toBe(ns("es")?.[k]);
    }
  });

  test("marcadores ICU: contador n/n OK, n/3 y plural «Ver los N puntos»", () => {
    for (const l of ["es", "en"] as const) {
      expect(ns(l)?.checklistCount).toContain("{ok}");
      expect(ns(l)?.checklistCount).toContain("{total}");
      expect(ns(l)?.measurementsCount).toContain("{count}");
      expect(ns(l)?.viewPoints).toMatch(/\{count, plural,/);
    }
    expect(ns("es")?.viewPoints).toContain("Ver los # puntos");
    expect(ns("en")?.viewPoints).toContain("View all # items");
    expect(ns("es")?.viewPoints).not.toBe(ns("en")?.viewPoints);
  });

  test("tono Aliado de Taller: sin «usted», sin «automático», sin «fotos» y frases cortas", () => {
    for (const l of ["es", "en"] as const) {
      for (const k of keys(ns(l))) {
        const text = String(ns(l)?.[k]);
        expect(text).not.toMatch(FORBIDDEN);
        expect(text).not.toMatch(/\busted(es)?\b|autom[aá]tic|automatic|fotos|photos/i);
        expect(text.length).toBeLessThanOrEqual(90);
      }
    }
  });

  test("«Inyección» como término fijo: el ΔT del inglés usa «supply air»", () => {
    expect(ns("en")?.deltaHint).toMatch(/supply air/i);
    expect(ns("es")?.deltaHint).toMatch(/inyecci[oó]n/i);
  });
});
