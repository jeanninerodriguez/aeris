import { describe, expect, test } from "vitest";
import { catalogs } from "./helpers/intl";

function keys(value: unknown, path = ""): string[] {
  if (typeof value === "string") return [path];
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) => keys(v, path ? `${path}.${k}` : k));
  }
  return [];
}
const strings = (value: unknown): string[] =>
  value && typeof value === "object"
    ? Object.values(value).flatMap(strings)
    : typeof value === "string"
      ? [value]
      : [];

const photos = (locale: "es" | "en") => (catalogs[locale] as Record<string, unknown>).Photos;

describe("catálogos de las fotos", () => {
  test("Photos existe en es y en con las mismas claves", () => {
    expect(keys(photos("es")).length).toBeGreaterThan(15);
    expect(keys(photos("en")).sort()).toEqual(keys(photos("es")).sort());
  });

  test("cada error de las fotos que clasifica el código tiene texto en los dos idiomas", () => {
    for (const key of [
      "photos_missing",
      "limit_reached",
      "locked",
      "not_editable",
      "too_large",
      "invalid_image",
      "hash_mismatch",
      "storage_unavailable",
      "server_error",
      "offline",
      "insecure",
      "decode_failed",
    ]) {
      for (const locale of ["es", "en"] as const) {
        const errors = (photos(locale) as { errors: Record<string, string> }).errors;
        expect(errors[key], `${locale}.Photos.errors.${key}`).toBeTruthy();
      }
    }
  });

  test("los mensajes con cifras usan {count} y {required} en los dos idiomas", () => {
    for (const locale of ["es", "en"] as const) {
      const text = (photos(locale) as { errors: { photos_missing: string } }).errors.photos_missing;
      expect(text).toContain("{count}");
      expect(text).toContain("{required}");
    }
  });

  test("sin códigos técnicos ni textos prohibidos en lo visible", () => {
    for (const locale of ["es", "en"] as const) {
      for (const text of strings(photos(locale))) {
        expect(text).not.toMatch(/photo_|_missing|snake_case|firma digital|digital signature/i);
      }
    }
  });

  test("Photos.manager (resumen del gerente) tiene texto en los dos idiomas", () => {
    for (const locale of ["es", "en"] as const) {
      const manager = (photos(locale) as { manager?: Record<string, string> }).manager;
      for (const key of ["total", "missing", "capturedAt"]) {
        expect(manager?.[key], `${locale}.Photos.manager.${key}`).toBeTruthy();
      }
    }
  });
});
