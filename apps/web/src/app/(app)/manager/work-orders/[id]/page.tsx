import { ManagerWorkOrderDetailView } from "@/components/manager/ManagerWorkOrderDetailView";
import { getChecklist, getPhotos, getSignature, getTechnicians, getWorkOrder } from "@/lib/api-server";
import { showsReportSummary } from "@/lib/report-summary";
import { canReviewWorkOrder } from "@/lib/review-work-order";
import { requireArea } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function ManagerWorkOrderPage({ params }: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  const [session, workOrder, technicians, photos] = await Promise.all([
    requireArea("manager"),
    getWorkOrder(id),
    getTechnicians(),
    getPhotos(id),
  ]);
  const canReview = canReviewWorkOrder(session.roles, session.user.id, workOrder.assigned_technician_id);
  // Resumen del parte: solo se leen checklist y firma cuando se va a mostrar. Un 404 es «no hay»;
  // cualquier otro error hace fallar la página.
  const summary = showsReportSummary(workOrder.status, workOrder.unlocked_blocks)
    ? await Promise.all([getChecklist(id), getSignature(id)])
    : null;
  return (
    <ManagerWorkOrderDetailView
      workOrder={workOrder}
      technicians={technicians}
      canReview={canReview}
      checklist={summary?.[0]}
      signature={summary?.[1]}
      photos={photos}
    />
  );
}
