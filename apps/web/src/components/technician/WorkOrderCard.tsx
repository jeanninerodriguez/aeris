import Link from "next/link";
import { useTranslations } from "next-intl";
import type { EquipmentSummary, WorkOrderListItem } from "@aeris/api-client/model";
import { StatusBadge } from "@/components/StatusBadge";
import { WorkOrderNumber } from "@/components/WorkOrderNumber";
import { shortDateLabel, statusTone } from "@/lib/my-work-orders";

const MAX_EQUIPMENT_LINES = 2;

// Tarjeta de «Mis OT»: cliente, «instalación · población», equipo(s) y estado. Toda ella es un
// enlace al detalle (también las de solo lectura).
export function WorkOrderCard({
  workOrder,
  today,
  overdue = false,
}: Readonly<{ workOrder: WorkOrderListItem; today: string; overdue?: boolean }>) {
  const t = useTranslations("WorkOrders");
  const technician = useTranslations("Technician");
  const typology = useTranslations("Equipment.typology");

  const installation = [workOrder.installation_name, workOrder.installation_city]
    .filter(Boolean)
    .join(" · ");
  const date = shortDateLabel(workOrder.scheduled_date, today);
  const dateText = date === null ? null : date.kind === "date" ? date.text : technician(`dateLabels.${date.kind}`);
  const shown = workOrder.equipment.slice(0, MAX_EQUIPMENT_LINES);
  const hidden = workOrder.equipment.length - shown.length;

  function equipmentLine(item: EquipmentSummary): string {
    const detail = [item.brand, item.model].filter(Boolean).join(" ");
    return [typology(item.typology), detail].filter(Boolean).join(" · ");
  }

  return (
    <li>
      <Link
        href={`/technician/work-orders/${workOrder.id}`}
        className="touch-target block rounded-lg border border-line bg-surface-raised p-4 hover:border-border-control"
      >
        <WorkOrderNumber id={workOrder.id} />
        <span className="block font-semibold break-words">{workOrder.customer_name}</span>
        <span className="block text-body-sm text-ink-muted break-words">{installation}</span>
        {shown.map((item) => (
          <span key={item.id} className="block text-body-sm text-ink-muted break-words">
            {equipmentLine(item)}
          </span>
        ))}
        {hidden > 0 && (
          <span className="block text-body-sm text-ink-muted">{t("moreEquipment", { count: hidden })}</span>
        )}
        <span className="mt-2 block">
          <StatusBadge tone={statusTone(workOrder.status)}>{t(`status.${workOrder.status}`)}</StatusBadge>
          {dateText !== null && (
            <>
              {" "}
              <span className="text-body-sm font-medium tabular-nums text-ink-muted">{dateText}</span>
            </>
          )}
          {overdue && (
            <>
              {" "}
              <StatusBadge tone="alerta">{technician("overdueMark")}</StatusBadge>
            </>
          )}
        </span>
      </Link>
    </li>
  );
}
