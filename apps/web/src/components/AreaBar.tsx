import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { AREAS, type AreaKey } from "@/lib/access";

// Barra superior común del panel (hasta que A2 la sustituya por el menú lateral): enlaces a las
// áreas a las que se accede y el menú de usuario.
export function AreaBar({ areas, menu }: Readonly<{ areas: readonly AreaKey[]; menu: ReactNode }>) {
  const t = useTranslations("Shell");
  return (
    <div className="border-b border-line bg-surface-raised px-4 py-3 md:px-8">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-x-6 gap-y-3">
        {areas.length > 0 && (
          <nav aria-label={t("navLabel")}>
            <ul className="flex flex-wrap gap-4">
              {areas.map((area) => (
                <li key={area}>
                  <Link href={AREAS[area].path} className="touch-target inline-flex items-center text-link underline">
                    {t(`areas.${area}`)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <div className="ml-auto">{menu}</div>
      </div>
    </div>
  );
}
