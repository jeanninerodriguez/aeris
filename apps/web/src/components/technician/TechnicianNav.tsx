"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

// Barra inferior fija de la PWA del técnico. Hoy solo tiene «Mis OT»; es la sección en la que está
// el técnico en cualquier pantalla de esta área, así que siempre está marcada como actual.
export function TechnicianNav() {
  const t = useTranslations("Technician.nav");
  const pathname = usePathname();
  return (
    <nav
      aria-label={t("label")}
      className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface-raised pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto flex max-w-3xl">
        <li className="flex-1">
          <Link
            href="/technician"
            aria-current={pathname === "/technician" ? "page" : "true"}
            className="touch-target flex items-center justify-center px-4 py-3 text-body font-semibold text-link underline"
          >
            {t("myWorkOrders")}
          </Link>
        </li>
      </ul>
    </nav>
  );
}
