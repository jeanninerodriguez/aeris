import { describe, expect, test } from "vitest";
import { catalogs } from "./helpers/intl";

// Catálogos: namespace «Signature» (es y en) y textos prohibidos. Las claves exactas las decide la
// implementación salvo las que usan los tests: Signature.clear y WorkOrders.submit.errors.signature_missing.

const FORBIDDEN = /firma\s+(digital|electr[oó]nica)|(digital|electronic)\s+signature|e-?signature/i;

function strings(value: unknown, path = ""): Array<[string, string]> {
  if (typeof value === "string") return [[path, value]];
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) => strings(v, path ? `${path}.${k}` : k));
  }
  return [];
}

describe("catálogos de la conformidad", () => {
  test("existe el namespace Signature en es y en con las mismas claves", () => {
    const es = strings((catalogs.es as Record<string, unknown>).Signature).map(([k]) => k).sort();
    const en = strings((catalogs.en as Record<string, unknown>).Signature).map(([k]) => k).sort();
    expect(es.length).toBeGreaterThan(8);
    expect(en).toEqual(es);
  });

  test("título exacto en español", () => {
    expect((catalogs.es as Record<string, { title?: string }>).Signature?.title).toBe("Conformidad con la intervención");
  });

  test("el título en inglés existe y no está en español", () => {
    const title = (catalogs.en as Record<string, { title?: string }>).Signature?.title;
    expect(typeof title).toBe("string");
    expect(title).not.toBe("Conformidad con la intervención");
  });

  test("«Falta la conformidad del cliente» en es; en en, texto propio", () => {
    expect(catalogs.es.WorkOrders.submit.errors).toHaveProperty("signature_missing", "Falta la conformidad del cliente.");
    const en = (catalogs.en.WorkOrders.submit.errors as Record<string, string>).signature_missing;
    expect(en).toBeTruthy();
    expect(en).not.toMatch(/conformidad/i);
  });

  test("hay un texto propio para checklist_locked en es y en", () => {
    const es = strings((catalogs.es as Record<string, unknown>).Checklist).find(([k]) => k.endsWith("errors.checklist_locked"));
    const en = strings((catalogs.en as Record<string, unknown>).Checklist).find(([k]) => k.endsWith("errors.checklist_locked"));
    expect(es?.[1]).toMatch(/conformidad/i);
    expect(en?.[1]).toBeTruthy();
  });

  test("ningún texto de ningún catálogo dice «firma digital» o «firma electrónica» (ni en inglés)", () => {
    for (const locale of ["es", "en"] as const) {
      const offenders = strings(catalogs[locale]).filter(([, v]) => FORBIDDEN.test(v));
      expect(offenders).toEqual([]);
    }
  });

  test("los textos de Signature no afirman cumplimiento legal ni «automático»", () => {
    for (const locale of ["es", "en"] as const) {
      const values = strings((catalogs[locale] as Record<string, unknown>).Signature).map(([, v]) => v);
      expect(values.length).toBeGreaterThan(0);
      for (const value of values) expect(value).not.toMatch(/autom[aá]tic|cumpl|legal|RITE|compliance|legally/i);
    }
  });
});
