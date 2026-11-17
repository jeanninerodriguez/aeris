import type { FormErrors, ValidationResult } from "./forms.ts";

// Asignar técnico y fecha (T3 desde pendiente, T4 desde asignada). Puro: sin Next ni DOM.
// `scheduled_date` es siempre texto «YYYY-MM-DD»: nunca pasa por Date ni toISOString().

export type AssignField = "technician_id" | "scheduled_date";
export type AssignFormValues = { technician_id: string; scheduled_date: string };

export type AssignOutcome =
  | { kind: "ok" }
  | { kind: "unauthorized" }
  | { kind: "forbidden" }
  | { kind: "not_found" }
  | { kind: "conflict" }
  | { kind: "invalid_technician" }
  | { kind: "validation"; fields: AssignField[] }
  | { kind: "server_error" };

export const ASSIGN_FIELDS: readonly AssignField[] = ["technician_id", "scheduled_date"];

// La API admite assign solo desde estos estados (state_machine.py: T3 y T4).
const ASSIGNABLE = new Set(["pending", "assigned"]);

export function canAssign(status: string): boolean {
  return ASSIGNABLE.has(status);
}

// Calendario real (bisiestos incluidos) sin construir ninguna fecha.
function isCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= (days[month - 1] ?? 0);
}

// `allowedTechnicianIds`: los de GET /technicians (solo activos). Otro id no se envía.
export function validateAssign(
  values: AssignFormValues,
  allowedTechnicianIds: readonly string[],
): ValidationResult<AssignField> {
  const errors: FormErrors<AssignField> = {};
  if (values.technician_id === "") errors.technician_id = "required";
  else if (!allowedTechnicianIds.includes(values.technician_id)) errors.technician_id = "invalid";
  if (values.scheduled_date === "") errors.scheduled_date = "required";
  else if (!isCalendarDate(values.scheduled_date)) errors.scheduled_date = "invalid";
  if (Object.keys(errors).length > 0) return { errors };
  return {
    data: { technician_id: values.technician_id, scheduled_date: values.scheduled_date },
    errors: {},
  };
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function validationFields(error: Record<string, unknown> | undefined): AssignField[] {
  const fields = error?.fields;
  if (!Array.isArray(fields)) return [];
  const out: AssignField[] = [];
  for (const item of fields) {
    const loc = asRecord(item)?.loc;
    if (!Array.isArray(loc) || loc[0] !== "body") continue;
    const name = ASSIGN_FIELDS.find((field) => field === loc[1]);
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
}

// Respuesta de POST /work-orders/{id}/transitions/assign. Clasificador propio: el de «Iniciar»
// (transition-response.ts) no distingue los 422. Nunca devuelve el `message` de la API.
export function classifyAssignResponse(status: number, body: unknown): AssignOutcome {
  switch (status) {
    case 200:
      return { kind: "ok" };
    case 401:
      return { kind: "unauthorized" };
    case 403:
      return { kind: "forbidden" };
    case 404:
      return { kind: "not_found" };
    case 409:
      return { kind: "conflict" };
    case 422: {
      const error = asRecord(asRecord(body)?.error);
      if (error?.code === "invalid_technician") return { kind: "invalid_technician" };
      return { kind: "validation", fields: validationFields(error) };
    }
    default:
      return { kind: "server_error" };
  }
}
