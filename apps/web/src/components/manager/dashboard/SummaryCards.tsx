import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import type { DashboardFigures } from "@/lib/manager-dashboard";

// Clases completas para que Tailwind las detecte.
const FIGURES = [
  { key: "open", href: "/manager/work-orders?estado=abiertas", color: "text-ink" },
  { key: "inProgress", href: "/manager/work-orders?estado=en-ejecucion", color: "text-estado-info" },
  { key: "pendingApproval", href: "/manager/work-orders?estado=pendientes-aprobacion", color: "text-estado-aviso" },
  { key: "unassigned", href: "/manager/work-orders?estado=pendientes", color: "text-estado-alerta" },
] as const;

// Las cuatro cifras, cada una enlace al listado filtrado. `className` fija la rejilla y cuándo se ve.
export function SummaryCards({ figures, className }: Readonly<{ figures: DashboardFigures; className: string }>) {
  const t = useTranslations("Manager.dashboard.figures");
  const format = useFormatter();
  return (
    <ul className={`gap-3 ${className}`}>
      {FIGURES.map((figure) => (
        <li key={figure.key}>
          <Link
            href={figure.href}
            className="touch-target flex h-full flex-col justify-between gap-1 rounded-lg border border-line bg-surface-raised p-3 hover:border-border-control"
          >
            <span className="text-label font-semibold break-words text-ink-muted">{t(figure.key)}</span>{" "}
            <span className={`font-body text-[28px] leading-tight font-bold tabular-nums ${figure.color}`}>{format.number(figures[figure.key])}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
