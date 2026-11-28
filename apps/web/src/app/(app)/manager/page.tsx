import { ManagerDashboard } from "@/components/manager/dashboard/ManagerDashboard";
import { getDashboardWorkOrders, getTechnicians } from "@/lib/api-server";
import { buildDashboard } from "@/lib/manager-dashboard";
import { requireArea } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function ManagerHome() {
  // El rol se comprueba antes de pedir ningún dato de la empresa.
  const session = await requireArea("manager");
  const [data, technicians] = await Promise.all([getDashboardWorkOrders(), getTechnicians()]);

  return (
    <ManagerDashboard
      userName={session.user.name}
      tenantName={session.tenant.name}
      dashboard={buildDashboard(data, technicians, new Date())}
      technicians={technicians}
    />
  );
}
