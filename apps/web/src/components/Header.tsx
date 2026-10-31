import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LocaleSwitcher } from "./LocaleSwitcher";
import { ThemeSwitcher } from "./ThemeSwitcher";

export async function Header() {
  const t = await getTranslations("Header");

  return (
    <header
      aria-label={t("preferences")}
      className="border-b border-line bg-surface-raised px-4 py-2 md:px-8"
    >
      <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <LocaleSwitcher />
        <ThemeSwitcher />
        <Link href="/status" className="touch-target inline-flex items-center text-link underline">
          {t("apiStatus")}
        </Link>
      </div>
    </header>
  );
}
