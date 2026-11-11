import type { FieldErrors, FieldValues, Resolver } from "react-hook-form";

type Validate<V> = (values: V) => { errors: Partial<Record<string, string>> };

// Resolver de react-hook-form sobre nuestras funciones validateX (que usan el esquema Zod
// generado). El error de cada campo lleva como `message` un CÓDIGO (required / invalid), no un
// texto: la interfaz lo traduce con los catálogos. zodResolver devolvería los textos de Zod.
export function validationResolver<V extends FieldValues>(validate: Validate<V>): Resolver<V> {
  return async (values) => {
    const { errors } = validate(values);
    const entries = Object.entries(errors).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    );
    if (entries.length === 0) return { values, errors: {} };
    const fieldErrors: Record<string, { type: string; message: string }> = {};
    for (const [field, code] of entries) fieldErrors[field] = { type: code, message: code };
    return { values: {}, errors: fieldErrors as FieldErrors<V> };
  };
}
