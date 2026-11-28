import { useFormatter, useTranslations } from "next-intl";
import type { TechnicianRow } from "@/lib/manager-dashboard";
import { DashboardSection } from "./DashboardSection";
import { TooManyNotice } from "./TooManyNotice";

const COLUMNS = ["assigned", "inProgress", "submitted"] as const;
const HEAD = "px-1 py-2 align-bottom text-label font-semibold break-words text-ink-muted";
const NAME = "px-2 py-3 text-left text-body-sm font-medium break-words";
const CELL = "px-1 py-3 text-right text-body-sm tabular-nums";

function Table({ rows }: Readonly<{ rows: readonly TechnicianRow[] }>) {
  const t = useTranslations("Manager.dashboard.technicians");
  const unavailable = useTranslations("WorkOrders.manager.technician");
  const title = t("title");
  const format = useFormatter();
  return (
    <div className="rounded-lg border border-line bg-surface-raised px-1">
      {/* table-fixed y anchos en porcentaje: cabe a 360 px y los textos largos parten de línea. */}
      <table aria-label={title} className="w-full table-fixed border-collapse">
        <thead>
          <tr>
            <th scope="col" className={`${HEAD} w-[31%] pl-2 text-left`}>
              {t("technician")}
            </th>
            {COLUMNS.map((column) => (
              <th key={column} scope="col" className={`${HEAD} text-right`}>
                {t(column)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.kind === "technician" ? row.id : row.kind} className="border-t border-line">
              <th scope="row" className={NAME}>
                {row.kind === "technician" ? row.name : unavailable("unavailable")}
              </th>
              {COLUMNS.map((column) => (
                <td key={column} className={CELL}>
                  {format.number(row[column])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// OT por técnico. null = no se puede calcular (carga truncada). Las OT de un técnico desactivado se
// muestran aunque no quede ninguno activo.
export function TechnicianTable({
  rows,
  hasActiveTechnicians,
}: Readonly<{ rows: readonly TechnicianRow[] | null; hasActiveTechnicians: boolean }>) {
  const t = useTranslations("Manager.dashboard.technicians");
  return (
    <DashboardSection title={t("title")}>
      {rows === null ? (
        <TooManyNotice />
      ) : (
        <>
          {!hasActiveTechnicians && <p className="mb-3 text-body-sm text-ink-muted">{t("empty")}</p>}
          {rows.length > 0 && <Table rows={rows} />}
        </>
      )}
    </DashboardSection>
  );
}
