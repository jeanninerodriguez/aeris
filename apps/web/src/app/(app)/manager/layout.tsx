import { ManagerShell } from "@/components/manager/ManagerShell";
import { UserMenuSlot } from "@/components/UserMenuSlot";
import { getPendingApprovalCount } from "@/lib/api-server";
import { requireArea } from "@/lib/session";

export default async function ManagerLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await requireArea("manager");
  // Contador del menú: si la API falla no hay contador, la pantalla sigue.
  const pending = await getPendingApprovalCount();
  const user = { name: session.user.name, tenantName: session.tenant.name, roles: session.roles };
  return (
    <ManagerShell
      tenantName={session.tenant.name}
      roles={session.roles}
      pending={pending}
      headerMenu={<UserMenuSlot {...user} />}
      sidebarMenu={<UserMenuSlot {...user} variant="sidebar" />}
    >
      {children}
    </ManagerShell>
  );
}
