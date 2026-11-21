import { useTranslations } from "next-intl";
import type { ChecklistOut } from "@aeris/api-client/model";
import { MEASUREMENT_FIELDS } from "@/lib/checklist";
import { formatMeasurementValue, thermalDelta } from "@/lib/report-summary";

const UNIT = { supply_air_temp_c: "°C", return_air_temp_c: "°C", air_speed_ms: "m/s" } as const;
const EM_DASH = "—";

function Value({ value, unit }: Readonly<{ value: string | null; unit: string }>) {
  return (
    <p className="mt-1 break-words">
      <span className="text-2xl font-bold">{value ?? EM_DASH}</span>
      {value !== null && <span className="ml-1 text-body-sm text-ink-muted">{unit}</span>}
    </p>
  );
}

// Tres mediciones con cifra grande y el salto térmico (ΔT) como dato informativo, sin rangos.
export function MeasurementCards({ checklist }: Readonly<{ checklist: ChecklistOut }>) {
  const t = useTranslations("Checklist");
  const r = useTranslations("ReportSummary");
  const delta = thermalDelta(checklist.supply_air_temp_c, checklist.return_air_temp_c);

  return (
    <div>
      <h3 className="font-heading text-base font-semibold">{t("measurementsTitle")}</h3>
      <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {MEASUREMENT_FIELDS.map((field) => (
          <div key={field} data-testid={`measurement-${field}`} className="min-w-0 rounded-lg border border-line bg-surface-raised p-3">
            <p className="text-body-sm text-ink-muted">{t(`measurements.${field}`)}</p>
            <Value value={formatMeasurementValue(checklist[field])} unit={UNIT[field]} />
          </div>
        ))}
        <div data-testid="thermal-delta" className="min-w-0 rounded-lg border border-line bg-estado-neutro-fondo p-3">
          <p className="text-body-sm text-ink-muted">{r("deltaTitle")}</p>
          <Value value={delta} unit="°C" />
          <p className="mt-1 text-caption text-ink-muted">{delta === null ? r("deltaMissing") : r("deltaHint")}</p>
        </div>
      </div>
    </div>
  );
}
