import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { UserMenuSlot } from "@/components/UserMenuSlot";
import { accessibleAreas, AREAS } from "@/lib/access";
import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";

// Capa autenticada mínima: la sesión se resuelve en el servidor antes de pintar nada.
export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await requireSession();
  const t = await getTranslations("Shell");
  const areas = accessibleAreas(session.roles);

  return (
    <>
      <div className="border-b border-line bg-surface-raised px-4 py-3 md:px-8">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-x-6 gap-y-3">
          {areas.length > 0 && (
            <nav aria-label={t("navLabel")}>
              <ul className="flex flex-wrap gap-4">
                {areas.map((area) => (
                  <li key={area}>
                    <Link
                      href={AREAS[area].path}
                      className="touch-target inline-flex items-center text-link underline"
                    >
                      {t(`areas.${area}`)}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
          <div className="ml-auto">
            <UserMenuSlot
              name={session.user.name}
              tenantName={session.tenant.name}
              roles={session.roles}
            />
          </div>
        </div>
      </div>
      {children}
    </>
  );
}
