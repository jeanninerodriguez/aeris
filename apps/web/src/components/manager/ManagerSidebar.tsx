"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { BrandIcon, BrandLogoDark } from "@/components/BrandIcon";
import { ClipboardIcon, DashboardIcon, UsersIcon, WrenchIcon } from "@/components/icons";
import { formatPendingCount, isNavActive, type NavItem, type NavKey } from "@/lib/manager-nav";

export const NAV_ICONS: Record<NavKey, () => React.JSX.Element> = {
  dashboard: DashboardIcon,
  workOrders: ClipboardIcon,
  customers: UsersIcon,
  myWorkOrders: WrenchIcon,
};

type SidebarProps = {
  items: readonly NavItem[];
  // «Mis OT» para quien también es técnico: aparte, al final y separado por una línea.
  extraItems: readonly NavItem[];
  tenantName: string | null;
  pending: number | null;
  // Menú de usuario (UserMenuSlot variante sidebar), pasado desde el servidor.
  menu: ReactNode;
};

const LINK =
  "touch-target relative flex h-11 items-center gap-3 rounded-md px-3 text-body-sm font-semibold focus-visible:outline-cian-claro md:justify-center lg:justify-start";
const IDLE = "text-hielo hover:bg-hielo/10";
const ACTIVE = "bg-cian-claro text-carbon hover:bg-cian-claro";

// Menú lateral del panel: 224 px desde 1024 px, plegado a 64 px (solo iconos) entre 768 y 1023 px y
// oculto por debajo (allí van la cabecera y la barra inferior). Carbon en los dos temas.
export function ManagerSidebar({ items, extraItems, tenantName, pending, menu }: Readonly<SidebarProps>) {
  const t = useTranslations("Manager.nav");
  const login = useTranslations("Login");
  const pathname = usePathname();
  const count = formatPendingCount(pending);

  function renderItem(item: NavItem) {
    const Icon = NAV_ICONS[item.key];
    const label = t(item.key);
    const withCount = item.key === "workOrders" && count !== null;
    const accessibleName = withCount ? `${label}, ${t("pending", { count: pending ?? 0 })}` : label;
    const active = isNavActive(pathname, item);
    return (
      <Link
        href={item.href}
        title={label}
        aria-label={accessibleName}
        aria-current={active ? "page" : undefined}
        className={`${LINK} ${active ? ACTIVE : IDLE}`}
      >
        <Icon />
        <span className="md:sr-only lg:not-sr-only">{label}</span>
        {withCount && (
          <span
            data-pending
            className="ml-auto rounded-pill bg-estado-aviso-fondo px-2 text-label font-semibold text-estado-aviso md:absolute md:right-1 md:top-1 md:ml-0 md:px-1 lg:static lg:ml-auto lg:px-2"
          >
            {count}
          </span>
        )}
      </Link>
    );
  }

  return (
    <aside className="fixed inset-y-0 left-0 z-20 hidden flex-col border-r border-(--sidebar-border) bg-carbon pl-[env(safe-area-inset-left)] text-hielo md:flex md:w-16 lg:w-56">
      <div className="flex h-14 items-center justify-center lg:h-auto lg:flex-col lg:items-start lg:gap-2 lg:px-5 lg:pt-6 lg:pb-4">
        <span className="lg:hidden">
          <BrandIcon variant="dark" />
        </span>
        <span className="hidden lg:block">
          <BrandLogoDark width={168} label={login("logoLabel")} />
        </span>
        {tenantName && (
          <span className="hidden max-w-full truncate text-body-sm text-hielo/80 lg:block">{tenantName}</span>
        )}
      </div>
      <nav aria-label={t("label")} className="flex-1 px-2 py-2 lg:px-3">
        <ul className="flex flex-col gap-1">
          {items.map((item) => (
            <li key={item.key}>{renderItem(item)}</li>
          ))}
          {extraItems.map((item) => (
            <li key={item.key} className="mt-2 border-t border-hielo/10 pt-2">
              {renderItem(item)}
            </li>
          ))}
        </ul>
      </nav>
      <div className="border-t border-hielo/10 p-2 lg:p-3">{menu}</div>
    </aside>
  );
}
