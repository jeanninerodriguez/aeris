import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRightIcon, WarningIcon } from "@/components/icons";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDate } from "@/lib/format-date";
import type { AttentionRow } from "@/lib/manager-dashboard";
import { statusTone } from "@/lib/my-work-orders";
import { workOrderNumber } from "@/lib/work-order-number";
import { DashboardSection } from "./DashboardSection";

function Row({ row }: Readonly<{ row: AttentionRow }>) {
  const t = useTranslations("Manager.dashboard.attention");
  const workOrders = useTranslations("WorkOrders");
  const { item } = row;
  // Una atrasada siempre tiene fecha (isOverdue la exige).
  const motive = row.kind === "ready" ? t("ready") : t("overdue", { date: formatDate(item.scheduled_date ?? "") });
  return (
    <li>
      <Link href={`/manager/work-orders/${item.id}`} className="touch-target flex items-center gap-2 p-3 hover:bg-surface">
        {/* En móvil el estado baja a una segunda línea, alineado a la derecha. */}
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
          <span data-row-text className="min-w-0 flex-1 basis-56 text-body-sm break-words">
            <span className="tabular-nums">{workOrders("number", { number: workOrderNumber(item.id) })}</span>
            {" · "}
            <span className="font-semibold">{item.customer_name}</span>
            {" · "}
            <span className="text-ink-muted">{motive}</span>
          </span>
          <span className="ml-auto">
            <StatusBadge tone={statusTone(item.status)}>{workOrders(`status.${item.status}`)}</StatusBadge>
          </span>
        </span>
        <ChevronRightIcon />
      </Link>
    </li>
  );
}

// «Requiere tu atención»: todas las filas, en el orden que llega. Con la carga truncada avisa de que
// puede faltar alguna y nunca afirma que no hay nada pendiente.
export function AttentionList({ rows, truncated }: Readonly<{ rows: readonly AttentionRow[]; truncated: boolean }>) {
  const t = useTranslations("Manager.dashboard.attention");
  return (
    <DashboardSection title={t("title")}>
      {truncated && (
        <Link
          href="/manager/work-orders"
          className="touch-target mb-3 flex items-center gap-2 rounded-md bg-estado-aviso-fondo p-3 text-body-sm font-semibold text-estado-aviso underline"
        >
          <WarningIcon />
          <span>{t("incomplete")}</span>
        </Link>
      )}
      {rows.length > 0 && (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface-raised">
          {rows.map((row) => (
            <Row key={row.item.id} row={row} />
          ))}
        </ul>
      )}
      {rows.length === 0 && !truncated && <p className="text-body-sm text-ink-muted">{t("empty")}</p>}
    </DashboardSection>
  );
}
