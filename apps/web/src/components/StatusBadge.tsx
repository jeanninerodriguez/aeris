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

// Un icono distinto por tono, de 12 px: el estado no se distingue solo por el color. Es decorativo
// (aria-hidden); el texto del chip es su nombre accesible.
const ICONS: Record<Tone, ReactNode> = {
  ok: <path d="M2.5 6.5 5 9l4.5-5" />,
  aviso: <path d="M6 1.5 11 10H1L6 1.5ZM6 5v2.25M6 8.75v.01" />,
  alerta: (
    <>
      <circle cx="6" cy="6" r="4.5" />
      <path d="M6 3.5v3M6 8.25v.01" />
    </>
  ),
  info: (
    <>
      <circle cx="6" cy="6" r="4.5" />
      <path d="M6 5.5v3M6 3.75v.01" />
    </>
  ),
  neutro: <path d="M2.5 6h7" />,
};

export function StatusBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-pill px-3 py-1 text-label font-semibold ${TONES[tone]}`}
    >
      <svg
        aria-hidden="true"
        focusable="false"
        width="12"
        height="12"
        viewBox="0 0 12 12"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="shrink-0"
      >
        {ICONS[tone]}
      </svg>
      <span>{children}</span>
    </span>
  );
}
