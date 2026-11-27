import { useTranslations } from "next-intl";
import type { ChecklistOut, PhotoOut, SignatureOut, TechnicianOut, WorkOrderDetail } from "@aeris/api-client/model";
import { AssignWorkOrderForm } from "@/components/manager/AssignWorkOrderForm";
import { DetailList } from "@/components/manager/DetailList";
import { DownloadReportButton } from "@/components/manager/DownloadReportButton";
import { PageHeader } from "@/components/manager/PageHeader";
import { PhotosSummary } from "@/components/manager/PhotosSummary";
import { ReportSummary } from "@/components/manager/ReportSummary";
import { ReviewActions } from "@/components/manager/ReviewActions";
import { StatusBadge } from "@/components/StatusBadge";
import { WorkOrderNumber } from "@/components/WorkOrderNumber";
import { canAssign } from "@/lib/assign-work-order";
import { formatDate } from "@/lib/format-date";
import { resolveTechnician } from "@/lib/manager-work-orders";
import { statusTone } from "@/lib/my-work-orders";
import { showsPhotosSummary } from "@/lib/photos";
import { showsReportDownload } from "@/lib/report-download";
import { showsReportSummary } from "@/lib/report-summary";

type Props = {
  workOrder: WorkOrderDetail;
  technicians: readonly TechnicianOut[];
  canReview: boolean;
  // Solo los carga la página cuando el resumen se va a mostrar; `undefined` = no cargado.
  checklist?: ChecklistOut | null;
  signature?: SignatureOut | null;
  photos: readonly PhotoOut[];
};

// Detalle del gerente. Asignar solo en los estados que admite la API; aprobar y pedir subsanación
// solo en pendiente de aprobación y si `canReview` (lo calcula la página con la sesión).
export function ManagerWorkOrderDetailView({ workOrder, technicians, canReview, checklist, signature, photos }: Readonly<Props>) {
  const t = useTranslations("WorkOrders");
  const manager = useTranslations("WorkOrders.manager");
  const assign = useTranslations("WorkOrders.assign");
  const common = useTranslations("Common");
  const typology = useTranslations("Equipment.typology");
  const equipmentFields = useTranslations("Equipment.fields");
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
      <p className="mt-1">
        <WorkOrderNumber id={workOrder.id} />
      </p>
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
            value: workOrder.scheduled_date ? formatDate(workOrder.scheduled_date) : null,
            tabular: true,
          },
          { label: t("fields.refrigerant"), value: workOrder.involves_refrigerant ? t("yes") : t("no") },
          { label: t("fields.reason"), value: workOrder.reason },
          { label: t("fields.description"), value: workOrder.description },
        ]}
      />

      {canAssign(workOrder.status) && (
        <section className="mt-6">
          <h2 className="font-heading text-lg font-semibold">{assign("title")}</h2>
          <AssignWorkOrderForm
            key={`${workOrder.assigned_technician_id ?? ""}|${workOrder.scheduled_date ?? ""}|${workOrder.status}`}
            workOrderId={workOrder.id}
            currentTechnicianId={workOrder.assigned_technician_id}
            currentDate={workOrder.scheduled_date}
            technicians={technicians}
          />
        </section>
      )}

      {checklist !== undefined &&
        signature !== undefined &&
        showsReportSummary(workOrder.status, workOrder.unlocked_blocks) && (
          <ReportSummary
            checklist={checklist}
            signature={signature}
            technicianName={technician.kind === "found" ? technician.name : manager(`technician.${technician.kind}`)}
          />
        )}

      {showsPhotosSummary(workOrder.status, photos.length) && (
        <PhotosSummary workOrderId={workOrder.id} status={workOrder.status} photos={photos} />
      )}

      <ReviewActions id={workOrder.id} status={workOrder.status} canReview={canReview} />

      {showsReportDownload(workOrder.status, workOrder.has_report) && (
        <DownloadReportButton workOrderId={workOrder.id} />
      )}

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
