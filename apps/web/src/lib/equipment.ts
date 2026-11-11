import {
  collectErrors,
  optionalText,
  parseWholeNumber,
  trimmed,
  type SchemaLike,
  type ValidationResult,
} from "./forms.ts";

export const EQUIPMENT_FIELDS = [
  "typology",
  "brand",
  "model",
  "serial_number",
  "location",
  "periodicity_months",
] as const;

export type EquipmentField = (typeof EQUIPMENT_FIELDS)[number];
export type EquipmentFormValues = Record<EquipmentField, string>;

const REQUIRED = new Set<string>(["typology"]);

// installation_id llega de la URL (ya validada como UUID). La periodicidad vacía se omite para que
// mande el valor por defecto de la API (6 meses); no se copia aquí.
export function normalizeEquipment(
  values: EquipmentFormValues,
  installationId: string,
): Record<string, unknown> {
  const data: Record<string, unknown> = {
    installation_id: installationId,
    typology: trimmed(values.typology),
    brand: optionalText(values.brand),
    model: optionalText(values.model),
    serial_number: optionalText(values.serial_number),
    location: optionalText(values.location),
  };
  const periodicity = parseWholeNumber(values.periodicity_months);
  if (periodicity !== undefined) data.periodicity_months = periodicity;
  return data;
}

export function validateEquipment(
  values: EquipmentFormValues,
  installationId: string,
  schema: SchemaLike,
): ValidationResult<EquipmentField> {
  const data = normalizeEquipment(values, installationId);
  const parsed = schema.safeParse(data);
  if (parsed.success) return { data, errors: {} };
  return { errors: collectErrors<EquipmentField>(parsed.error?.issues ?? [], REQUIRED) };
}
