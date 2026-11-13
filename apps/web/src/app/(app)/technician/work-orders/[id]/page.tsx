import { WorkOrderDetailView } from "@/components/technician/WorkOrderDetailView";
import { getWorkOrder } from "@/lib/api-server";
import { requireArea } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function WorkOrderPage({ params }: Readonly<{ params: Promise<{ id: string }> }>) {
  const session = await requireArea("technician");
  const workOrder = await getWorkOrder((await params).id);
  return <WorkOrderDetailView workOrder={workOrder} userId={session.user.id} />;
}
