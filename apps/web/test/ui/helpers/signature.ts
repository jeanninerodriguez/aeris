import type { SignatureOut } from "@aeris/api-client/model";

export const SIGNATURE_HASH = "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90";

// 14/07/2026 08:30 UTC = 10:30 en Madrid (verano, UTC+2).
export function makeSignature(over: Partial<SignatureOut> = {}): SignatureOut {
  return {
    signed_at: "2026-07-14T08:30:00Z",
    signer_name: "Marta Ruiz",
    signer_role: "Responsable de mantenimiento",
    snapshot_sha256: SIGNATURE_HASH,
    ...over,
  };
}

export const apiError = (code: string, extra: Record<string, unknown> = {}) => ({
  error: { code, message: "mensaje técnico que no debe verse", request_id: "r-1", ...extra },
});
