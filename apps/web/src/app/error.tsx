"use client";

import { useTranslations } from "next-intl";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const t = useTranslations("ErrorPage");

  return (
    <main className="mx-auto max-w-3xl px-4 pt-[calc(2rem+env(safe-area-inset-top))] pb-8 md:px-8">
      <h1 className="font-heading text-3xl font-bold md:text-4xl">{t("title")}</h1>
      <p className="mt-2 text-body-sm text-ink-muted">{t("intro")}</p>
      <button
        type="button"
        onClick={reset}
        className="touch-target mt-4 rounded-md bg-action px-4 text-body font-semibold text-on-action"
      >
        {t("retry")}
      </button>
    </main>
  );
}
