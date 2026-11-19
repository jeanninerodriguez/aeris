// Clasifica la respuesta de un POST de alta. Nunca devuelve el texto `message` de la API: la UI
// solo usa catálogos propios.

export type CreateOutcome =
  | { kind: "created"; id: string }
  | { kind: "conflict_tax_id" }
  | { kind: "not_found" }
  | { kind: "validation"; fields: string[] }
  | { kind: "forbidden" }
  | { kind: "unauthorized" }
  | { kind: "server_error" };

export type ClassifyOptions = {
  // Campos del formulario que se pueden marcar con un 422.
  fields: readonly string[];
  // Solo los clientes tienen conflicto de NIF.
  taxIdConflict?: boolean;
};

export function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

// Forma de la API (apps/api/src/aeris/errors.py): {"error": {code, message, request_id, fields?}},
// con fields = [{loc: ["body", "campo"], message}].
export function errorOf(body: unknown): Record<string, unknown> | undefined {
  return asRecord(asRecord(body)?.error);
}

function validationFields(body: unknown, known: readonly string[]): string[] {
  const fields = errorOf(body)?.fields;
  if (!Array.isArray(fields)) return [];
  const out: string[] = [];
  for (const item of fields) {
    const loc = asRecord(item)?.loc;
    if (!Array.isArray(loc) || loc[0] !== "body") continue;
    const name = loc[1];
    if (typeof name === "string" && known.includes(name) && !out.includes(name)) out.push(name);
  }
  return out;
}

export function classifyCreateResponse(
  status: number,
  body: unknown,
  options: ClassifyOptions,
): CreateOutcome {
  switch (status) {
    case 201: {
      const id = asRecord(body)?.id;
      return typeof id === "string" && id !== "" ? { kind: "created", id } : { kind: "server_error" };
    }
    case 409:
      return options.taxIdConflict && errorOf(body)?.code === "customer_tax_id_exists"
        ? { kind: "conflict_tax_id" }
        : { kind: "server_error" };
    case 404:
      return { kind: "not_found" };
    case 422:
      return { kind: "validation", fields: validationFields(body, options.fields) };
    case 403:
      return { kind: "forbidden" };
    case 401:
      return { kind: "unauthorized" };
    default:
      return { kind: "server_error" };
  }
}
