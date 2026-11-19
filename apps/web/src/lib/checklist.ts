import type { FieldCode, SchemaLike } from "./forms.ts";

// Formulario del checklist de la OT (PUT parcial). Puro: sin Next ni DOM. Los resultados usan los
// valores reales de la API (AnswerIn.result): ok / incident / na.

export const MEASUREMENT_FIELDS = ["supply_air_temp_c", "return_air_temp_c", "air_speed_ms"] as const;
export type MeasurementField = (typeof MEASUREMENT_FIELDS)[number];

export type ChecklistFieldCode = FieldCode | "out_of_range";
// Claves: un campo de medición o `answers.<código del ítem>`.
export type ChecklistErrors = Record<string, ChecklistFieldCode>;

export type ChecklistItemSpec = { code: string; response_type: string };

export type ChecklistAnswerValues = {
  result: string; // "" (sin elegir) | "ok" | "incident" | "na"
  observation: string;
};

export type ChecklistFormValues = {
  answers: Record<string, ChecklistAnswerValues>;
  supply_air_temp_c: string;
  return_air_temp_c: string;
  air_speed_ms: string;
};

// Mediciones guardadas en el servidor (null = sin valor). Sirven para saber si un campo vaciado
// había tenido valor: entonces se envía null para borrarlo.
export type SavedMeasurements = Partial<Record<MeasurementField, number | null>>;

export type ChecklistValidation = { data?: Record<string, unknown>; errors: ChecklistErrors };

// Mismos topes que el backend (apps/api/src/aeris/checklists/schemas.py).
const RANGES: Record<MeasurementField, { min: number; max: number }> = {
  supply_air_temp_c: { min: -100, max: 100 },
  return_air_temp_c: { min: -100, max: 100 },
  air_speed_ms: { min: 0, max: 100 },
};

const RESULTS = new Set(["ok", "incident", "na"]);
const DECIMAL = /^-?\d+(?:[.,]\d{1,2})?$/;

export function answerKey(code: string): string {
  return `answers.${code}`;
}

// Vacío = undefined (no se envía); algo que no es un decimal de hasta 2 cifras = NaN.
export function parseMeasurement(value: string): number | undefined {
  const text = value.trim();
  if (text === "") return undefined;
  if (!DECIMAL.test(text)) return Number.NaN;
  const n = Number(text.replace(",", "."));
  return n === 0 ? 0 : n; // evita -0
}

export function validateChecklist(
  values: ChecklistFormValues,
  items: readonly ChecklistItemSpec[],
  schema: SchemaLike,
  saved: SavedMeasurements = {},
): ChecklistValidation {
  const errors: ChecklistErrors = {};
  const answers: Array<{ item_code: string; result: string; observation: string | null }> = [];
  const specs = new Map(items.map((i) => [i.code, i.response_type]));

  for (const [code, value] of Object.entries(values.answers)) {
    if (value.result === "") continue;
    const type = specs.get(code);
    if (type === undefined || !RESULTS.has(value.result) || (value.result === "na" && type !== "ok_incidencia_na")) {
      errors[answerKey(code)] = "invalid";
      continue;
    }
    if (value.result === "incident") {
      const observation = value.observation.trim();
      if (observation === "") errors[answerKey(code)] = "required";
      else answers.push({ item_code: code, result: "incident", observation });
    } else {
      answers.push({ item_code: code, result: value.result, observation: null });
    }
  }

  const data: Record<string, unknown> = { answers };
  for (const field of MEASUREMENT_FIELDS) {
    const n = parseMeasurement(values[field]);
    if (n === undefined) {
      if (saved[field] != null) data[field] = null; // vaciada con valor guardado: la API la borra
      continue;
    }
    const { min, max } = RANGES[field];
    if (!Number.isFinite(n)) errors[field] = "invalid";
    else if (n < min || n > max) errors[field] = "out_of_range";
    else data[field] = n;
  }

  if (Object.keys(errors).length === 0) {
    const parsed = schema.safeParse(data);
    if (!parsed.success) {
      for (const issue of parsed.error?.issues ?? []) {
        const [head, index] = issue.path;
        if (head === "answers" && typeof index === "number" && answers[index]) {
          errors[answerKey(answers[index].item_code)] ??= "invalid";
        } else if (typeof head === "string") {
          errors[head] ??= "invalid";
        }
      }
    }
  }

  return Object.keys(errors).length > 0 ? { errors } : { data, errors: {} };
}
