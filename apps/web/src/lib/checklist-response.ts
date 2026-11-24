import { classifyCreateResponse, errorOf } from "./create-response.ts";
import { photosMissingFrom } from "./photos.ts";
import { classifyTransitionResponse, type TransitionOutcome } from "./transition-response.ts";

// Respuesta del PUT del checklist y del submit. Nunca devuelve el `message` de la API.

export type ChecklistOutcome =
  | Exclude<TransitionOutcome, { kind: "not_found" }>
  | { kind: "not_found" }
  | { kind: "checklist_not_found" }
  | { kind: "checklist_locked" }
  | { kind: "signature_missing" }
  | { kind: "photos_missing"; count: number; required: number }
  | { kind: "validation"; fields: string[] }
  | { kind: "checklist_incomplete"; missingItems: string[]; missingMeasurements: string[] };

// Campos del cuerpo del PUT que un 422 puede señalar.
export const CHECKLIST_BODY_FIELDS = [
  "answers",
  "supply_air_temp_c",
  "return_air_temp_c",
  "air_speed_ms",
] as const;

function stringList(value: unknown): string[] | undefined {
  return Array.isArray(value) && value.every((v) => typeof v === "string")
    ? (value as string[]).slice()
    : undefined;
}

export function classifyChecklistResponse(status: number, body: unknown): ChecklistOutcome {
  const error = errorOf(body);
  if (status === 404 && error?.code === "checklist_not_found") return { kind: "checklist_not_found" };
  if (status === 409 && error?.code === "checklist_locked") return { kind: "checklist_locked" };
  if (status === 422) {
    if (error?.code === "signature_missing") return { kind: "signature_missing" };
    if (error?.code === "photos_missing") {
      const missing = photosMissingFrom(body);
      return missing ? { kind: "photos_missing", ...missing } : { kind: "server_error" };
    }
    if (error?.code === "checklist_incomplete") {
      const missingItems = stringList(error.missing_items);
      const missingMeasurements = stringList(error.missing_measurements);
      return missingItems && missingMeasurements
        ? { kind: "checklist_incomplete", missingItems, missingMeasurements }
        : { kind: "server_error" };
    }
    const out = classifyCreateResponse(422, body, { fields: CHECKLIST_BODY_FIELDS });
    return out.kind === "validation" ? out : { kind: "server_error" };
  }
  return classifyTransitionResponse(status);
}
