import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

type BrandHomeLinkProps = {
  // Zona en la que se está: el logo lleva a su inicio, también con doble rol.
  area: "manager" | "technician";
  className?: string;
  // Logo o icono de marca. El nombre del enlace lo da aria-label, no el alt de la imagen.
  children: ReactNode;
};

const HOME = { manager: "/manager", technician: "/technician" } as const;

export function BrandHomeLink({ area, className = "", children }: Readonly<BrandHomeLinkProps>) {
  const t = useTranslations("Shell.logoLink");
  return (
    <Link
      href={HOME[area]}
      aria-label={t(area)}
      className={`touch-target inline-flex shrink-0 items-center justify-center rounded-md ${className}`.trim()}
    >
      {children}
    </Link>
  );
}
