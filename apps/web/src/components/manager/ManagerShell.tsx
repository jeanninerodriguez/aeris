import type { ReactNode } from "react";
import { TechnicianHeader } from "@/components/TechnicianHeader";
import type { Role } from "@/lib/access";
import { navItemsFor } from "@/lib/manager-nav";
import { ManagerBottomBar } from "./ManagerBottomBar";
import { ManagerSidebar } from "./ManagerSidebar";

type ShellProps = {
  tenantName: string | null;
  roles: readonly Role[];
  pending: number | null;
  // Menú de usuario para la cabecera móvil y para el pie del menú lateral (dos instancias de servidor).
  headerMenu: ReactNode;
  sidebarMenu: ReactNode;
  children: ReactNode;
};

// Marco del panel: cabecera de 56 px y barra inferior bajo 768 px; menú lateral desde 768 px (plegado
// a 64 px hasta 1023 px). El contenido deja sitio con un margen izquierdo igual al ancho del menú.
export function ManagerShell({ tenantName, roles, pending, headerMenu, sidebarMenu, children }: Readonly<ShellProps>) {
  const { main, extra } = navItemsFor(roles);
  return (
    <>
      <div className="md:hidden">
        <TechnicianHeader area="manager" tenantName={tenantName} menu={headerMenu} />
      </div>
      <ManagerSidebar items={main} extraItems={extra} tenantName={tenantName} pending={pending} menu={sidebarMenu} />
      <div className="pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0 md:pl-(--sidebar-w-collapsed) lg:pl-(--sidebar-w)">{children}</div>
      <ManagerBottomBar items={main} extraItems={extra} pending={pending} />
    </>
  );
}
