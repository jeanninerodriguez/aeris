import { TechnicianHeader } from "@/components/TechnicianHeader";
import { UserMenuSlot } from "@/components/UserMenuSlot";
import { canAccessArea } from "@/lib/access";
import { requireArea } from "@/lib/session";

export default async function TechnicianLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await requireArea("technician");
  return (
    <>
      <TechnicianHeader
        area="technician"
        tenantName={session.tenant.name}
        showManagerLink={canAccessArea(session.roles, "manager")}
        menu={<UserMenuSlot name={session.user.name} tenantName={session.tenant.name} roles={session.roles} />}
      />
      <main className="mx-auto max-w-3xl px-4 pt-6 pb-6 md:px-8">{children}</main>
    </>
  );
}
