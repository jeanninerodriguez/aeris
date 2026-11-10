import Link from "next/link";
import { getTranslations } from "next-intl/server";

export default async function NotFound() {
  const t = await getTranslations("NotFound");

  return (
    <main className="mx-auto max-w-100 px-4 py-10 text-center md:py-16">
      <h1 className="font-heading text-xl font-semibold md:text-3xl">{t("title")}</h1>
      <p className="mt-2 text-body text-ink-muted">{t("body")}</p>
      <Link
        href="/"
        className="touch-target mt-6 inline-flex items-center justify-center rounded-md bg-action px-4 text-body font-semibold text-on-action"
      >
        {t("home")}
      </Link>
    </main>
  );
}
