export type LoginValues = { email: string; password: string };
// Esquema inyectado (el generado en @aeris/api-client/zod): así este módulo no depende del cliente
// generado y se puede probar con node --test.
export type LoginSchema = {
  safeParse: (input: unknown) => {
    success: boolean;
    error?: { issues: ReadonlyArray<{ code: string; path: ReadonlyArray<PropertyKey> }> };
  };
};

export type LoginFieldErrors = {
  email?: "required" | "invalid";
  password?: "required" | "invalid";
};

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+$/;

// Validación en cliente solo para la experiencia de uso; la real la hace la API. Los límites de
// longitud salen del esquema generado. El correo se recorta antes de enviarlo.
export function validateLogin(
  values: LoginValues,
  schema: LoginSchema,
): {
  data?: LoginValues;
  errors: LoginFieldErrors;
} {
  const email = values.email.trim();
  const errors: LoginFieldErrors = {};
  const parsed = schema.safeParse({ email, password: values.password });
  if (!parsed.success) {
    for (const issue of parsed.error?.issues ?? []) {
      const field = issue.path[0];
      if (field !== "email" && field !== "password") continue;
      errors[field] ??= issue.code === "too_small" ? "required" : "invalid";
    }
  }
  if (!errors.email && !EMAIL_SHAPE.test(email)) errors.email = "invalid";
  if (Object.keys(errors).length > 0) return { errors };
  return { data: { email, password: values.password }, errors };
}

export type LoginOutcome = "success" | "invalid_credentials" | "server_error";

// Todo 401 es la misma respuesta: la UI no distingue email inexistente, contraseña mala, cuenta
// inactiva ni bloqueada. Cualquier otra cosa (422, 5xx, 429...) es un fallo sobrio genérico.
export function classifyLoginResponse(status: number, code?: string): LoginOutcome {
  if (status === 200) return "success";
  if (status === 401 && (code === undefined || code === "invalid_credentials")) {
    return "invalid_credentials";
  }
  return "server_error";
}

// La línea de ayuda («habla con el administrador») solo tiene sentido con el error de credenciales;
// en fallos de red o de servidor no ayuda. El mensaje principal no distingue casos (anti-enumeración).
export function showsAdminHelp(error: "invalid_credentials" | "server_error" | "offline" | null): boolean {
  return error === "invalid_credentials";
}

export type LogoutOutcome = "done" | "failed";

// 204 cierra; 401 es «ya cerrada». 403 (CSRF) u otros fallos no cierran: se avisa.
export function classifyLogoutResponse(status: number): LogoutOutcome {
  return status === 204 || status === 401 ? "done" : "failed";
}
