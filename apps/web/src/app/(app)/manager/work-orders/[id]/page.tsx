import { ManagerWorkOrderDetailView } from "@/components/manager/ManagerWorkOrderDetailView";
import { getTechnicians, getWorkOrder } from "@/lib/api-server";
import { canReviewWorkOrder } from "@/lib/review-work-order";
import { requireArea } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function ManagerWorkOrderPage({ params }: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  const [session, workOrder, technicians] = await Promise.all([
    requireArea("manager"),
    getWorkOrder(id),
    getTechnicians(),
  ]);
  const canReview = canReviewWorkOrder(session.roles, session.user.id, workOrder.assigned_technician_id);
  return <ManagerWorkOrderDetailView workOrder={workOrder} technicians={technicians} canReview={canReview} />;
}
