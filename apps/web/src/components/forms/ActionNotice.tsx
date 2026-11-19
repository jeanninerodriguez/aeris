import type { ReactNode } from "react";

// Aviso de éxito de una acción (aprobar, subsanar...). role="status": se anuncia sin interrumpir.
export function ActionNotice({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div
      role="status"
      className="rounded-md border border-estado-ok bg-estado-ok-fondo p-3 text-body-sm text-estado-ok"
    >
      {children}
    </div>
  );
}
