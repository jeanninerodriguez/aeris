import { useFormatter, useTranslations } from "next-intl";
import type { PlanningCounts } from "@/lib/manager-dashboard";
import { DashboardSection } from "./DashboardSection";
import { TooManyNotice } from "./TooManyNotice";

// Clases completas para que Tailwind las detecte.
const SEGMENTS = [
  { key: "overdue", color: "bg-estado-alerta" },
  { key: "today", color: "bg-estado-info" },
  { key: "upcoming", color: "bg-estado-neutro" },
] as const;

function Bar({ counts }: Readonly<{ counts: PlanningCounts }>) {
  const t = useTranslations("Manager.dashboard.planning");
  const format = useFormatter();
  return (
    <>
      {/* Decorativa: los datos están en la leyenda, con palabra y número. */}
      <div aria-hidden="true" data-planning-bar className="flex h-3 gap-0.5 overflow-hidden rounded-pill">
        {SEGMENTS.filter((segment) => counts[segment.key] > 0).map((segment) => (
          <div key={segment.key} className={`min-w-1 basis-0 ${segment.color}`} style={{ flexGrow: counts[segment.key] }} />
        ))}
      </div>
      <ul data-planning-legend className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-body-sm">
        {SEGMENTS.map((segment) => (
          <li key={segment.key} className="flex items-center gap-2">
            <span aria-hidden="true" className={`size-3 shrink-0 rounded-pill ${segment.color}`} />
            <span className="text-ink-muted">{t(segment.key)}</span>
            <span className="font-bold tabular-nums">{format.number(counts[segment.key])}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

// Reparto por fecha de las OT sin enviar. null = no se puede calcular (carga truncada).
export function PlanningBar({ counts }: Readonly<{ counts: PlanningCounts | null }>) {
  const t = useTranslations("Manager.dashboard.planning");
  return (
    <DashboardSection title={t("title")}>
      {counts === null ? (
        <TooManyNotice />
      ) : (
        <>
          {counts.overdue + counts.today + counts.upcoming === 0 ? (
            <p className="text-body-sm text-ink-muted">{t("empty")}</p>
          ) : (
            <Bar counts={counts} />
          )}
          {counts.undated > 0 && (
            <p className="mt-2 text-body-sm tabular-nums text-ink-muted">{t("undated", { count: counts.undated })}</p>
          )}
        </>
      )}
    </DashboardSection>
  );
}
