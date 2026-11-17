import { collectErrors, optionalText, trimmed, type FormErrors, type SchemaLike, type ValidationResult } from "./forms.ts";

// Alta de OT del gerente. Puro: sin Next ni DOM. La OT nace en «pendiente»: no lleva técnico ni
// fecha (se asignan después, desde el detalle).

export const NEW_WORK_ORDER_FIELDS = [
  "type",
  "equipment_ids",
  "involves_refrigerant",
  "has_checklist",
  "criticality",
  "reason",
  "description",
] as const;

export type NewWorkOrderField = (typeof NEW_WORK_ORDER_FIELDS)[number];

export type NewWorkOrderFormValues = {
  type: string;
  equipment_ids: string[];
  // "yes" | "no" | "" (sin elegir): refrigerante y checklist no tienen valor por defecto.
  involves_refrigerant: string;
  has_checklist: string;
  criticality: string;
  reason: string;
  description: string;
};

export const MAX_EQUIPMENT_PER_WORK_ORDER = 50;

const REQUIRED = new Set<string>(["type", "equipment_ids", "involves_refrigerant", "has_checklist"]);

// «sí» / «no» exactos; cualquier otra cosa es «sin elegir» (el esquema lo rechaza al faltar).
function yesNo(value: string): boolean | undefined {
  if (value === "yes") return true;
  if (value === "no") return false;
  return undefined;
}

export function normalizeNewWorkOrder(
  values: NewWorkOrderFormValues,
  installationId: string,
): Record<string, unknown> {
  return {
    installation_id: installationId,
    type: trimmed(values.type),
    equipment_ids: [...values.equipment_ids],
    involves_refrigerant: yesNo(values.involves_refrigerant),
    has_checklist: yesNo(values.has_checklist),
    criticality: optionalText(values.criticality),
    reason: optionalText(values.reason),
    description: optionalText(values.description),
  };
}

// `installationEquipmentIds`: los equipos de ESA instalación. Un id que no esté ahí (de otra
// instalación o inventado) no se envía nunca.
export function validateNewWorkOrder(
  values: NewWorkOrderFormValues,
  installationId: string,
  installationEquipmentIds: readonly string[],
  schema: SchemaLike,
): ValidationResult<NewWorkOrderField> {
  const data = normalizeNewWorkOrder(values, installationId);
  const parsed = schema.safeParse(data);
  const errors: FormErrors<NewWorkOrderField> = parsed.success
    ? {}
    : collectErrors<NewWorkOrderField>(parsed.error?.issues ?? [], REQUIRED);

  const ids = values.equipment_ids;
  const allowed = new Set(installationEquipmentIds);
  const hasForeign = ids.some((id) => !allowed.has(id));
  const hasRepeated = new Set(ids).size !== ids.length;
  if (ids.length > 0 && (hasForeign || hasRepeated || ids.length > MAX_EQUIPMENT_PER_WORK_ORDER)) {
    errors.equipment_ids = "invalid";
  }

  if (Object.keys(errors).length > 0) return { errors };
  return { data, errors: {} };
}
