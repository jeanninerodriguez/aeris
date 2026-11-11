// Piezas comunes de validación de formularios de alta. Puras: sin Next ni DOM.

export type FieldCode = "required" | "invalid";

// Esquema inyectado (el generado en @aeris/api-client/zod), como en login.ts.
export type SchemaLike = {
  safeParse: (input: unknown) => {
    success: boolean;
    error?: { issues: ReadonlyArray<{ code: string; path: ReadonlyArray<PropertyKey> }> };
  };
};

export type FormErrors<K extends string> = Partial<Record<K, FieldCode>>;

export type ValidationResult<K extends string> = {
  data?: Record<string, unknown>;
  errors: FormErrors<K>;
};

export const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+$/;

export function trimmed(value: string): string {
  return value.trim();
}

// Opcional de texto: recortado y, si queda vacío, null (la API lo guarda como «sin dato»).
export function optionalText(value: string): string | null {
  const text = value.trim();
  return text === "" ? null : text;
}

// Entero de meses escrito por la persona. Vacío = undefined (se omite y manda el valor por defecto
// de la API). Cualquier otra cosa que no sean dígitos da NaN, que el esquema rechaza como inválido.
export function parseWholeNumber(value: string): number | undefined {
  const text = value.trim();
  if (text === "") return undefined;
  return /^\d+$/.test(text) ? Number(text) : Number.NaN;
}

// Convierte los avisos del esquema en un código por campo (el primero de cada campo). En un campo
// obligatorio, cualquier fallo es «falta» (vacío o sin elegir); en uno opcional, «revisa».
export function collectErrors<K extends string>(
  issues: ReadonlyArray<{ code: string; path: ReadonlyArray<PropertyKey> }>,
  required: ReadonlySet<string>,
): FormErrors<K> {
  const errors: Partial<Record<string, FieldCode>> = {};
  for (const issue of issues) {
    const field = issue.path[0];
    if (typeof field !== "string") continue;
    errors[field] ??= required.has(field) ? "required" : "invalid";
  }
  return errors as FormErrors<K>;
}

export type FieldMessageKey =
  | "required"
  | "invalid"
  | "email_invalid"
  | "periodicity_invalid"
  | "tax_id_exists";

// Clave del catálogo (Forms.fieldErrors.*) para el texto de un error de campo.
export function fieldMessageKey(field: string, code: string): FieldMessageKey {
  if (code === "tax_id_exists") return "tax_id_exists";
  if (code === "invalid" && field === "contact_email") return "email_invalid";
  if (code === "invalid" && field === "periodicity_months") return "periodicity_invalid";
  return code === "required" ? "required" : "invalid";
}
