import {
  collectErrors,
  EMAIL_SHAPE,
  optionalText,
  trimmed,
  type SchemaLike,
  type ValidationResult,
} from "./forms.ts";

export const CUSTOMER_FIELDS = [
  "type",
  "name",
  "tax_id",
  "contact_name",
  "contact_phone",
  "contact_email",
  "report_language",
] as const;

export type CustomerField = (typeof CUSTOMER_FIELDS)[number];
export type CustomerFormValues = Record<CustomerField, string>;

const REQUIRED = new Set<string>(["type", "name", "report_language"]);

export function normalizeCustomer(values: CustomerFormValues): Record<string, unknown> {
  return {
    type: trimmed(values.type),
    name: trimmed(values.name),
    tax_id: optionalText(values.tax_id),
    contact_name: optionalText(values.contact_name),
    contact_phone: optionalText(values.contact_phone),
    contact_email: optionalText(values.contact_email),
    report_language: trimmed(values.report_language),
  };
}

// Validación en cliente solo para la experiencia de uso; la real la hace la API.
export function validateCustomer(
  values: CustomerFormValues,
  schema: SchemaLike,
): ValidationResult<CustomerField> {
  const data = normalizeCustomer(values);
  const parsed = schema.safeParse(data);
  const errors = parsed.success
    ? {}
    : collectErrors<CustomerField>(parsed.error?.issues ?? [], REQUIRED);
  const email = data.contact_email;
  if (typeof email === "string" && !EMAIL_SHAPE.test(email)) errors.contact_email ??= "invalid";
  return Object.keys(errors).length > 0 ? { errors } : { data, errors };
}
