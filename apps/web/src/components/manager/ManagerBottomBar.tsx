"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { formatPendingCount, isNavActive, type NavItem } from "@/lib/manager-nav";
import { NAV_ICONS } from "@/lib/manager-nav-icons";

type BottomBarProps = {
  items: readonly NavItem[];
  extraItems: readonly NavItem[];
  pending: number | null;
};

// Barra de navegación inferior (< 768 px): las mismas secciones que el menú lateral, 56 px, con el
// safe-area abajo y a los lados. «Mis OT» (doble rol) va el último, sin línea.
export function ManagerBottomBar({ items, extraItems, pending }: Readonly<BottomBarProps>) {
  const t = useTranslations("Manager.nav");
  const pathname = usePathname();
  const count = formatPendingCount(pending);

  return (
    <nav
      aria-label={t("label")}
      className="fixed inset-x-0 bottom-0 z-20 border-t border-(--sidebar-border) bg-carbon pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] text-hielo md:hidden"
    >
      <ul className="flex h-14">
        {[...items, ...extraItems].map((item) => {
          const Icon = NAV_ICONS[item.key];
          const label = t(item.key);
          const withCount = item.badge === "pending" && count !== null;
          const active = isNavActive(pathname, item);
          return (
            <li key={item.key} className="flex-1">
              <Link
                href={item.href}
                aria-label={withCount ? `${label}, ${t("pending", { count: pending ?? 0 })}` : label}
                aria-current={active ? "page" : undefined}
                className={`touch-target relative flex h-full flex-col items-center justify-center gap-0.5 text-label font-semibold focus-visible:outline-cian-claro ${
                  active ? "bg-cian-claro text-carbon" : "text-hielo hover:bg-hielo/10"
                }`}
              >
                <Icon />
                <span>{label}</span>
                {withCount && (
                  <span
                    data-pending
                    className="absolute top-1 right-1/4 rounded-pill bg-estado-aviso-fondo px-1 text-label font-semibold text-estado-aviso"
                  >
                    {count}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
