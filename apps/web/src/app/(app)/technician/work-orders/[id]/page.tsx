import { WorkOrderDetailView } from "@/components/technician/WorkOrderDetailView";
import { getChecklist, getWorkOrder } from "@/lib/api-server";
import { requireArea } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function WorkOrderPage({ params }: Readonly<{ params: Promise<{ id: string }> }>) {
  const session = await requireArea("technician");
  const { id } = await params;
  const [workOrder, checklist] = await Promise.all([getWorkOrder(id), getChecklist(id)]);
  return <WorkOrderDetailView workOrder={workOrder} userId={session.user.id} checklist={checklist} />;
}
