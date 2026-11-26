import { z } from "zod";
import type { RequestFixBodyUnlockedBlocksItem } from "@aeris/api-client/model";
import { canAccessArea, type Role } from "./access.ts";

// Aprobar (T9) y pedir subsanación (T10) una OT en pendiente de aprobación. Puro: sin Next ni DOM.

export type ReviewBlock = RequestFixBodyUnlockedBlocksItem;

// Los cuatro bloques que la API permite desbloquear (RequestFixBody), en orden canónico.
export const REVIEW_BLOCKS = [
  "photos",
  "measurements",
  "observations",
  "materials",
] as const satisfies readonly ReviewBlock[];

export const REASON_MAX_LENGTH = 2000;

// El Zod generado de request-fix solo trae el mínimo; el máximo y el recorte van aquí. La API sigue
// siendo quien valida de verdad.
const requestFixSchema = z.object({
  reason: z.string().trim().min(1).max(REASON_MAX_LENGTH),
  unlocked_blocks: z.array(z.enum(REVIEW_BLOCKS)).min(1),
});

export type RequestFixValues = { reason: string; unlocked_blocks: string[] };
export type RequestFixErrors = { reason?: "required" | "too_long"; unlocked_blocks?: "required" };
export type RequestFixResult = {
  data?: { reason: string; unlocked_blocks: ReviewBlock[] };
  errors: RequestFixErrors;
};

export type ReviewOutcome =
  | { kind: "ok" }
  | { kind: "unauthorized" }
  | { kind: "forbidden" }
  | { kind: "not_found" }
  | { kind: "conflict" }
  | { kind: "validation" }
  | { kind: "server_error" };

// La API admite approve y request-fix solo desde este estado (state_machine.py: T9 y T10).
export function canReviewStatus(status: string): boolean {
  return status === "pending_approval";
}

// Rol de gerente o administrador y no ser el técnico asignado (regla «not_own» de la API: nadie
// aprueba sus propias OT). Solo oculta botones; la API decide de verdad.
export function canReviewWorkOrder(
  roles: readonly Role[],
  userId: string,
  assignedTechnicianId: string | null,
): boolean {
  return canAccessArea(roles, "manager") && assignedTechnicianId !== userId;
}

export function validateRequestFix(values: RequestFixValues): RequestFixResult {
  const parsed = requestFixSchema.safeParse(values);
  if (parsed.success) {
    const chosen = new Set<string>(parsed.data.unlocked_blocks);
    return {
      data: {
        reason: parsed.data.reason,
        unlocked_blocks: REVIEW_BLOCKS.filter((block) => chosen.has(block)),
      },
      errors: {},
    };
  }
  const errors: RequestFixErrors = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0];
    if (field === "reason") errors.reason ??= issue.code === "too_big" ? "too_long" : "required";
    else if (field === "unlocked_blocks") errors.unlocked_blocks = "required";
  }
  return { errors };
}

// Respuesta de POST /work-orders/{id}/transitions/approve y /request-fix. Nunca devuelve el
// `message` de la API: la interfaz usa solo textos de catálogo.
export function classifyReviewResponse(status: number): ReviewOutcome {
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
    case 422:
      return { kind: "validation" };
    default:
      return { kind: "server_error" };
  }
}

// Approve genera el informe: sus fallos propios tienen mensaje y en todos la OT sigue pendiente de
// aprobación, salvo el corte del proxy (504), tras el que la API puede haber terminado.
export type ApproveReportError =
  | "signature_integrity_error"
  | "report_generation_failed"
  | "storage_unavailable"
  | "report_busy"
  | "approve_timeout";

const APPROVE_ERRORS: Readonly<Record<string, number>> = {
  signature_integrity_error: 409,
  report_generation_failed: 500,
  storage_unavailable: 503,
  report_busy: 503,
};

export function classifyApproveError(status: number, body: unknown): ApproveReportError | null {
  if (status === 504) return "approve_timeout";
  const code = (body as { error?: { code?: unknown } } | null | undefined)?.error?.code;
  if (typeof code !== "string" || !Object.hasOwn(APPROVE_ERRORS, code)) return null;
  return APPROVE_ERRORS[code] === status ? (code as ApproveReportError) : null;
}
