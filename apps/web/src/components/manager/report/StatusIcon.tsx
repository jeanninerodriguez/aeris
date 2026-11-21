export type StatusIconKind = "ok" | "warning" | "alert" | "none";

// Iconos de estado en SVG inline (no hay librería de iconos). Decorativos: el significado lo lleva el texto.
export function StatusIcon({ kind, className = "size-5 shrink-0" }: Readonly<{ kind: StatusIconKind; className?: string }>) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {kind === "ok" && <path d="M5 12.5l4.5 4.5L19 7.5" />}
      {kind === "warning" && <path d="M12 4l9 16H3L12 4zM12 10v4M12 17.5v.01" />}
      {kind === "alert" && <path d="M12 3l9 9-9 9-9-9 9-9zM12 8v5M12 16v.01" />}
      {kind === "none" && <path d="M6 12h12" />}
    </svg>
  );
}
