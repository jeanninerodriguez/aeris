import {
  collectErrors,
  optionalText,
  trimmed,
  type SchemaLike,
  type ValidationResult,
} from "./forms.ts";

export const INSTALLATION_FIELDS = [
  "name",
  "address_line",
  "postal_code",
  "city",
  "province",
  "building_use",
  "contact_name",
  "contact_phone",
  "access_notes",
  "contract_text",
] as const;

export type InstallationField = (typeof INSTALLATION_FIELDS)[number];
export type InstallationFormValues = Record<InstallationField, string>;

const REQUIRED = new Set<string>(["name", "address_line", "building_use"]);

// customer_id llega de la URL (ya validada como UUID), nunca de un campo del formulario.
export function normalizeInstallation(
  values: InstallationFormValues,
  customerId: string,
): Record<string, unknown> {
  return {
    customer_id: customerId,
    name: trimmed(values.name),
    address_line: trimmed(values.address_line),
    postal_code: optionalText(values.postal_code),
    city: optionalText(values.city),
    province: optionalText(values.province),
    building_use: trimmed(values.building_use),
    contact_name: optionalText(values.contact_name),
    contact_phone: optionalText(values.contact_phone),
    access_notes: optionalText(values.access_notes),
    contract_text: optionalText(values.contract_text),
  };
}

export function validateInstallation(
  values: InstallationFormValues,
  customerId: string,
  schema: SchemaLike,
): ValidationResult<InstallationField> {
  const data = normalizeInstallation(values, customerId);
  const parsed = schema.safeParse(data);
  if (parsed.success) return { data, errors: {} };
  return { errors: collectErrors<InstallationField>(parsed.error?.issues ?? [], REQUIRED) };
}
