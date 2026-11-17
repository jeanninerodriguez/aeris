import { ManagerWorkOrderDetailView } from "@/components/manager/ManagerWorkOrderDetailView";
import { getTechnicians, getWorkOrder } from "@/lib/api-server";

export const dynamic = "force-dynamic";

export default async function ManagerWorkOrderPage({ params }: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  const [workOrder, technicians] = await Promise.all([getWorkOrder(id), getTechnicians()]);
  return <ManagerWorkOrderDetailView workOrder={workOrder} technicians={technicians} />;
}
