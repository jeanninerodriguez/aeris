import { AreaBar } from "@/components/AreaBar";
import { UserMenuSlot } from "@/components/UserMenuSlot";
import { accessibleAreas } from "@/lib/access";
import { requireArea } from "@/lib/session";

export default async function ManagerLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await requireArea("manager");
  return (
    <>
      <AreaBar
        areas={accessibleAreas(session.roles)}
        menu={<UserMenuSlot name={session.user.name} tenantName={session.tenant.name} roles={session.roles} />}
      />
      {children}
    </>
  );
}
