import { useLocale, useTranslations } from "next-intl";
import type { TechnicianOut, WorkOrderDetail } from "@aeris/api-client/model";
import { DetailList } from "@/components/manager/DetailList";
import { PageHeader } from "@/components/manager/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { formatPlainDate } from "@/lib/format-date";
import { resolveTechnician } from "@/lib/manager-work-orders";
import { statusTone } from "@/lib/my-work-orders";

type Props = { workOrder: WorkOrderDetail; technicians: readonly TechnicianOut[] };

// Detalle de solo lectura: sin botones ni formularios (las acciones llegan en las partes 2 y 3).
export function ManagerWorkOrderDetailView({ workOrder, technicians }: Readonly<Props>) {
  const t = useTranslations("WorkOrders");
  const manager = useTranslations("WorkOrders.manager");
  const common = useTranslations("Common");
  const typology = useTranslations("Equipment.typology");
  const equipmentFields = useTranslations("Equipment.fields");
  const locale = useLocale();
  const { installation } = workOrder;

  const cityLine = [installation.postal_code, installation.city].filter(Boolean).join(" ");
  const address = [installation.address_line, cityLine].filter(Boolean).join(", ");
  const technician = resolveTechnician(workOrder.assigned_technician_id, technicians);

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 md:px-8">
      <PageHeader
        title={workOrder.customer_name}
        backHref="/manager/work-orders"
        backLabel={common("backToWorkOrders")}
      />
      <p className="mt-2">
        <StatusBadge tone={statusTone(workOrder.status)}>{t(`status.${workOrder.status}`)}</StatusBadge>
      </p>

      <DetailList
        items={[
          { label: manager("fields.customer"), value: workOrder.customer_name },
          {
            label: manager("fields.technician"),
            value: technician.kind === "found" ? technician.name : manager(`technician.${technician.kind}`),
          },
          { label: t("fields.installation"), value: installation.name },
          { label: t("fields.address"), value: address },
          { label: t("fields.type"), value: t(`type.${workOrder.type}`) },
          {
            label: t("fields.scheduledDate"),
            value: workOrder.scheduled_date ? formatPlainDate(workOrder.scheduled_date, locale) : null,
          },
          { label: t("fields.refrigerant"), value: workOrder.involves_refrigerant ? t("yes") : t("no") },
          { label: t("fields.reason"), value: workOrder.reason },
          { label: t("fields.description"), value: workOrder.description },
        ]}
      />

      {workOrder.equipment.length > 0 && (
        <section className="mt-6">
          <h2 className="font-heading text-lg font-semibold">{t("fields.equipment")}</h2>
          {workOrder.equipment.map((item) => (
            <DetailList
              key={item.id}
              items={[
                { label: equipmentFields("typology"), value: typology(item.typology) },
                { label: equipmentFields("brand"), value: item.brand },
                { label: equipmentFields("model"), value: item.model },
                { label: equipmentFields("location"), value: item.location },
              ]}
            />
          ))}
        </section>
      )}
    </main>
  );
}
