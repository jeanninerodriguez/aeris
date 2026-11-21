import { useLocale, useTranslations } from "next-intl";
import type { ChecklistOut } from "@aeris/api-client/model";
import { MEASUREMENT_FIELDS } from "@/lib/checklist";
import { checklistLabel, formatMeasurement } from "@/lib/checklist-form";

// Vista de solo lectura (la OT ya no está en ejecución): lo guardado, o «—» si no hay nada.
export function ChecklistReadOnly({ checklist, hint }: Readonly<{ checklist: ChecklistOut; hint?: string }>) {
  const t = useTranslations("Checklist");
  const locale = useLocale();

  return (
    <div className="space-y-4">
      <p className="text-body-sm text-ink-muted">{hint ?? t("readOnlyHint")}</p>
      <ul className="space-y-3">
        {checklist.items.map((item) => (
          <li key={item.code} className="rounded-md border border-border-control p-3">
            <p className="font-semibold">{checklistLabel(item.label, locale)}</p>
            <p>{item.result ? t(`results.${item.result}`) : t("empty")}</p>
            {item.result === "incident" && item.observation && (
              <p className="mt-1 whitespace-pre-wrap break-words text-body-sm">{item.observation}</p>
            )}
          </li>
        ))}
      </ul>
      <div>
        <h3 className="font-heading text-base font-semibold">{t("measurementsTitle")}</h3>
        <dl className="mt-2 space-y-2">
          {MEASUREMENT_FIELDS.map((field) => (
            <div key={field}>
              <dt className="text-body-sm font-semibold">{t(`measurements.${field}`)}</dt>
              <dd>{checklist[field] == null ? t("empty") : formatMeasurement(checklist[field])}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
