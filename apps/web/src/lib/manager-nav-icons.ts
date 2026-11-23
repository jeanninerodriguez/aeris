import { ClipboardIcon, DashboardIcon, UsersIcon, WrenchIcon } from "@/components/icons";
import type { NavKey } from "./manager-nav";

// Iconos del menú por clave. Aparte de manager-nav.ts, que se queda en lógica pura sin componentes.
export const NAV_ICONS: Record<NavKey, () => React.JSX.Element> = {
  dashboard: DashboardIcon,
  workOrders: ClipboardIcon,
  customers: UsersIcon,
  myWorkOrders: WrenchIcon,
};
