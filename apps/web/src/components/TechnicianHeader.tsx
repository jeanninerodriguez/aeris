import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { BrandHomeLink } from "./BrandHomeLink";
import { BrandIcon } from "./BrandIcon";

type TechnicianHeaderProps = {
  // Área en la que se usa la cabecera. «Panel» solo se ofrece desde el área del técnico.
  area: "manager" | "technician";
  tenantName: string | null;
  // Botón del menú de usuario (UserMenuSlot), pasado desde el servidor.
  menu: ReactNode;
  // Solo para quien también es gerente: un enlace al panel, para no quedarse sin salida.
  showManagerLink?: boolean;
};

// Cabecera de la PWA del técnico: 56 px, icono de marca de 32 px (enlace al inicio de la zona) y empresa a la izquierda, menú de
// usuario a la derecha. Sin «Mis OT» ni «Cerrar sesión» sueltos (el cierre vive en el menú).
export function TechnicianHeader({ area, tenantName, menu, showManagerLink = false }: Readonly<TechnicianHeaderProps>) {
  const t = useTranslations("Shell");
  return (
    // Con viewport-fit=cover el contenido llega bajo el notch: se respeta el safe-area (arriba y en
    // horizontal, para el móvil girado). La altura útil sigue siendo de 56 px (h-14 en el interior).
    <header className="border-b border-line bg-surface-raised pt-[env(safe-area-inset-top)] pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] md:px-8">
      <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {/* El margen negativo compensa la zona táctil de 44 px: el icono de 32 px no se desplaza. */}
          <BrandHomeLink area={area} className="-mx-1.5">
            <BrandIcon />
          </BrandHomeLink>
          {tenantName && <span className="truncate text-body font-semibold">{tenantName}</span>}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {area === "technician" && showManagerLink && (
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
