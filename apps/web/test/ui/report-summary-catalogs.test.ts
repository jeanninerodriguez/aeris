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
