import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { BrandIcon } from "./BrandIcon";

type TechnicianHeaderProps = {
  tenantName: string | null;
  // Botón del menú de usuario (UserMenuSlot), pasado desde el servidor.
  menu: ReactNode;
  // Solo para quien también es gerente: un enlace al panel, para no quedarse sin salida.
  showManagerLink?: boolean;
};

// Cabecera de la PWA del técnico: 56 px, icono de marca de 32 px y empresa a la izquierda, menú de
// usuario a la derecha. Sin «Mis OT» ni «Cerrar sesión» sueltos (el cierre vive en el menú).
export function TechnicianHeader({ tenantName, menu, showManagerLink = false }: Readonly<TechnicianHeaderProps>) {
  const t = useTranslations("Shell");
  return (
    <header className="h-14 border-b border-line bg-surface-raised px-4 md:px-8">
      <div className="mx-auto flex h-full max-w-3xl items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <BrandIcon />
          {tenantName && <span className="truncate text-body font-semibold">{tenantName}</span>}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {showManagerLink && (
            <Link href="/manager" className="touch-target inline-flex items-center text-body-sm text-link underline">
              {t("areas.manager")}
            </Link>
          )}
          {menu}
        </div>
      </div>
    </header>
  );
}
