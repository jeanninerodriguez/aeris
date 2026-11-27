import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ChecklistOut, PhotoOut, SignatureOut, WorkOrderDetail } from "@aeris/api-client/model";
import { StatusBadge } from "@/components/StatusBadge";
import { WorkOrderNumber } from "@/components/WorkOrderNumber";
import { DetailList } from "@/components/manager/DetailList";
import { formatDate } from "@/lib/format-date";
import { canStartWorkOrder, statusTone } from "@/lib/my-work-orders";
import { ChecklistSection } from "./ChecklistSection";
import { ClientAcceptanceSection } from "./ClientAcceptanceSection";
import { PhotosSection } from "./PhotosSection";
import { StartWorkOrderButton } from "./StartWorkOrderButton";
import { SubmitWorkOrderButton } from "./SubmitWorkOrderButton";

// `checklist` es null (o falta) si la OT no tiene checklist: entonces no hay sección.
// `signature` es el resumen de la firma (null si la OT aún no está firmada).
type Props = {
  workOrder: WorkOrderDetail;
  userId: string;
  checklist?: ChecklistOut | null;
  signature?: SignatureOut | null;
  photos?: PhotoOut[];
  technicianName?: string;
};

export function WorkOrderDetailView({
  workOrder,
  userId,
  checklist = null,
  signature = null,
  photos = [],
  technicianName = "",
}: Readonly<Props>) {
  const t = useTranslations("WorkOrders");
  const nav = useTranslations("Technician.nav");
  const typology = useTranslations("Equipment.typology");
  const equipmentFields = useTranslations("Equipment.fields");
  const { installation } = workOrder;

  const cityLine = [installation.postal_code, installation.city].filter(Boolean).join(" ");
  const address = [installation.address_line, cityLine].filter(Boolean).join(", ");

  // Las fotos van antes de la conformidad: son parte de lo que se firma.
  const canWork =
    workOrder.status === "in_progress" && workOrder.assigned_technician_id === userId && !signature;
  const acceptance = (
    <>
      <PhotosSection workOrderId={workOrder.id} canEdit={canWork} initialPhotos={photos} />
      <ClientAcceptanceSection
        workOrderId={workOrder.id}
        status={workOrder.status}
        canSign={canWork}
        signature={signature}
        technicianName={technicianName}
      />
    </>
  );

  return (
    <div>
      <Link href="/technician" className="touch-target inline-flex items-center text-link underline">
        {nav("myWorkOrders")}
      </Link>
      <h1 className="mt-1 font-heading text-2xl font-bold break-words md:text-3xl">
        {workOrder.customer_name}
      </h1>
      <p className="mt-1">
        <WorkOrderNumber id={workOrder.id} />
      </p>
      <p className="mt-2">
        <StatusBadge tone={statusTone(workOrder.status)}>{t(`status.${workOrder.status}`)}</StatusBadge>
      </p>

      <DetailList
        items={[
          { label: t("fields.installation"), value: installation.name },
          { label: t("fields.address"), value: address },
          { label: t("fields.type"), value: t(`type.${workOrder.type}`) },
          {
            label: t("fields.scheduledDate"),
            value: workOrder.scheduled_date ? formatDate(workOrder.scheduled_date) : null,
            tabular: true,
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

      {canStartWorkOrder(workOrder, userId) && (
        <div className="mt-6">
          <StartWorkOrderButton workOrderId={workOrder.id} />
        </div>
      )}

      {checklist ? (
        <ChecklistSection
          workOrderId={workOrder.id}
          status={workOrder.status}
          checklist={checklist}
          signed={signature !== null}
          unlockedBlocks={workOrder.unlocked_blocks}
        >
          {acceptance}
        </ChecklistSection>
      ) : (
        <>
          {acceptance}
          <div className="mt-6">
            <SubmitWorkOrderButton workOrderId={workOrder.id} status={workOrder.status} />
          </div>
        </>
      )}
    </div>
  );
}
