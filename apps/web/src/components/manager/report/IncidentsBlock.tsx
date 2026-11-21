import { useLocale, useTranslations } from "next-intl";
import type { ChecklistOut } from "@aeris/api-client/model";
import { StatusIcon } from "@/components/manager/report/StatusIcon";
import { checklistLabel } from "@/lib/checklist-form";

type Item = ChecklistOut["items"][number];

// Lo que el gerente debe decidir primero: cada incidencia con su observación. Sin ellas, una línea.
export function IncidentsBlock({ incidents }: Readonly<{ incidents: readonly Item[] }>) {
  const t = useTranslations("ReportSummary");
  const locale = useLocale();

  if (incidents.length === 0) {
    return (
      <p data-testid="incidents-block" className="flex items-center gap-2 text-estado-ok">
        <StatusIcon kind="ok" />
        <span className="font-semibold">{t("noIncidents")}</span>
      </p>
    );
  }
  return (
    <div data-testid="incidents-block">
      <h3 className="font-heading text-base font-semibold">{t("incidentsTitle")}</h3>
      <ul className="mt-2 space-y-2">
        {incidents.map((item) => (
          <li key={item.code} className="rounded-lg border border-estado-alerta bg-estado-alerta-fondo p-3 text-estado-alerta">
            <p className="flex items-start gap-2 font-semibold">
              <StatusIcon kind="alert" className="mt-0.5 size-5 shrink-0" />
              <span className="min-w-0 break-words">{checklistLabel(item.label, locale)}</span>
            </p>
            <p className="mt-1 whitespace-pre-wrap break-words text-body-sm">
              {item.observation || t("noObservation")}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
