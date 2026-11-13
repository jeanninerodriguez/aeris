// Clasifica la respuesta de POST /work-orders/{id}/transitions/{accion}. A diferencia de las altas,
// responde 200 (no 201). Nunca devuelve el `message` de la API: la UI usa solo sus catálogos.

export type TransitionOutcome =
  | { kind: "ok" }
  | { kind: "unauthorized" }
  | { kind: "forbidden" }
  | { kind: "not_found" }
  | { kind: "conflict" }
  | { kind: "server_error" };

export function classifyTransitionResponse(status: number): TransitionOutcome {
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
    default:
      return { kind: "server_error" };
  }
}
