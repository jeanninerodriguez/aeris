import { useLocale, useTranslations } from "next-intl";
import type { ChecklistOut } from "@aeris/api-client/model";
import { StatusIcon, type StatusIconKind } from "@/components/manager/report/StatusIcon";
import { checklistLabel } from "@/lib/checklist-form";
import { shouldCollapseChecklist } from "@/lib/report-summary";

type Item = ChecklistOut["items"][number];

const ICON: Record<NonNullable<Item["result"]> | "empty", StatusIconKind> = {
  ok: "ok",
  incident: "alert",
  na: "none",
  empty: "warning",
};
const ITEM_CLASS: Record<NonNullable<Item["result"]> | "empty", string> = {
  ok: "border-line text-ink",
  incident: "border-estado-alerta bg-estado-alerta-fondo text-estado-alerta",
  na: "border-line text-ink-muted",
  empty: "border-estado-aviso bg-estado-aviso-fondo text-estado-aviso",
};

// Puntos del checklist en cuadrícula (1 columna a 360 px, 2 desde sm) dentro de un <details>:
// cerrado si todo está resuelto; abierto si hay incidencias o puntos sin responder.
export function ChecklistGrid({ items }: Readonly<{ items: readonly Item[] }>) {
  const t = useTranslations("Checklist");
  const r = useTranslations("ReportSummary");
  const locale = useLocale();
  const collapsed = shouldCollapseChecklist(items);

  return (
    <details open={!collapsed} className="rounded-lg border border-line bg-surface-raised">
      <summary className="flex min-h-11 cursor-pointer items-center px-3 font-semibold">
        {collapsed ? r("viewPoints", { count: items.length }) : r("checklistPoints")}
      </summary>
      <ul data-testid="checklist-grid" className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-2">
        {items.map((item) => {
          const result = item.result ?? "empty";
          return (
            <li
              key={item.code}
              data-result={result}
              className={`min-w-0 rounded-md border p-3 ${ITEM_CLASS[result]}`}
            >
              <p className="break-words font-semibold">{checklistLabel(item.label, locale)}</p>
              <p className="mt-1 flex items-center gap-2 text-body-sm">
                <StatusIcon kind={ICON[result]} className="size-4 shrink-0" />
                <span>{item.result ? t(`results.${item.result}`) : t("empty")}</span>
              </p>
              {item.result === "incident" && item.observation && (
                <p className="mt-1 whitespace-pre-wrap break-words text-body-sm">{item.observation}</p>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
