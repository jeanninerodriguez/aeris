import type { ReactNode } from "react";

type Tone = "ok" | "aviso" | "alerta" | "info" | "neutro";

// Clases completas para que Tailwind las detecte (no construir nombres dinámicos).
const TONES: Record<Tone, string> = {
  ok: "bg-estado-ok-fondo text-estado-ok",
  aviso: "bg-estado-aviso-fondo text-estado-aviso",
  alerta: "bg-estado-alerta-fondo text-estado-alerta",
  info: "bg-estado-info-fondo text-estado-info",
  neutro: "bg-estado-neutro-fondo text-estado-neutro",
};

export function StatusBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-block rounded-pill px-3 py-1 text-label font-semibold ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}
