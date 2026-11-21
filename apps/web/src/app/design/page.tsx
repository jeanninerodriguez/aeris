import { getTranslations } from "next-intl/server";
import { Button } from "@/components/Button";
import { StatusBadge } from "@/components/StatusBadge";

export default async function Home() {
  const t = await getTranslations("Home");

  return (
    <main className="mx-auto max-w-3xl px-4 pt-[calc(2rem+env(safe-area-inset-top))] pb-8 md:px-8">
      <h1 className="font-heading text-3xl font-bold md:text-4xl">{t("title")}</h1>
      <p className="mt-2 text-body-sm text-ink-muted">{t("intro")}</p>

      <section className="mt-8 rounded-lg border border-line bg-surface-raised p-4 md:p-6">
        <h2 className="font-heading text-xl font-semibold">{t("typography.title")}</h2>
        <p className="mt-3 font-heading text-lg font-semibold">{t("typography.heading600")}</p>
        <p className="font-heading text-lg font-bold">{t("typography.heading700")}</p>
        <p className="mt-3 text-body">{t("typography.body400")}</p>
        <p className="text-body font-semibold">{t("typography.body600")}</p>
        <p className="text-body font-bold">{t("typography.body700")}</p>
        <p className="text-body-sm">{t("typography.small")}</p>
        <p className="text-caption text-ink-muted">{t("typography.caption")}</p>
      </section>

      <section className="mt-6 rounded-lg border border-line bg-surface-raised p-4 md:p-6">
        <h2 className="font-heading text-xl font-semibold">{t("samples.title")}</h2>
        <div className="mt-4 flex flex-wrap gap-2">
          <StatusBadge tone="ok">{t("samples.ok")}</StatusBadge>
          <StatusBadge tone="aviso">{t("samples.warning")}</StatusBadge>
          <StatusBadge tone="alerta">{t("samples.alert")}</StatusBadge>
          <StatusBadge tone="info">{t("samples.info")}</StatusBadge>
          <StatusBadge tone="neutro">{t("samples.neutral")}</StatusBadge>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <Button>{t("samples.primaryButton")}</Button>
          <a href="#" className="touch-target inline-flex items-center text-link underline">{t("samples.sampleLink")}</a>
        </div>
      </section>
    </main>
  );
}
