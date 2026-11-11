import type { ReactNode } from "react";

export function FormAlert({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div
      role="alert"
      className="rounded-md border border-estado-alerta bg-estado-alerta-fondo p-3 text-body-sm text-estado-alerta"
    >
      {children}
    </div>
  );
}
