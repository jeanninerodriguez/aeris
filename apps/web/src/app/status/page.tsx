import { getTranslations } from "next-intl/server";
import { StatusBadge } from "@/components/StatusBadge";
import type { ApiStatus } from "@/lib/api-status";
import { fetchApiStatus } from "@/lib/fetch-api-status";

const TONES = { available: "ok", degraded: "aviso", unreachable: "alerta" } as const satisfies
  Record<ApiStatus, "ok" | "aviso" | "alerta">;

// Se consulta en cada petición: nunca se sirve un estado cacheado.
export const dynamic = "force-dynamic";

export default async function ApiStatusPage() {
  const t = await getTranslations("ApiStatus");
  const status = await fetchApiStatus();

  return (
    <main className="mx-auto max-w-3xl px-4 pt-[calc(2rem+env(safe-area-inset-top))] pb-8 md:px-8">
      <h1 className="font-heading text-3xl font-bold md:text-4xl">{t("title")}</h1>
      <p className="mt-2 text-body-sm text-ink-muted">{t("intro")}</p>

      <section className="mt-8 rounded-lg border border-line bg-surface-raised p-4 md:p-6">
        <h2 className="font-heading text-xl font-semibold">{t("current")}</h2>
        <div role="status" className="mt-4 flex flex-wrap items-center gap-3">
          <StatusBadge tone={TONES[status]}>{t(`states.${status}.label`)}</StatusBadge>
          <p className="text-body-sm">{t(`states.${status}.description`)}</p>
        </div>
      </section>
    </main>
  );
}
