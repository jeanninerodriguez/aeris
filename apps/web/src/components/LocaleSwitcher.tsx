import { getLocale, getTranslations } from "next-intl/server";
import { setLocale } from "@/i18n/actions";
import { locales } from "@/i18n/config";
import { PreferenceOption } from "./PreferenceOption";

// El nombre de cada idioma se muestra en su propio idioma (lang propio por opción).
const LABELS = { es: "ES", en: "EN" } as const;

export async function LocaleSwitcher() {
  const t = await getTranslations("Header.language");
  const current = await getLocale();

  return (
    <form action={setLocale}>
      <fieldset className="flex flex-wrap items-center gap-2">
        <legend className="sr-only">{t("legend")}</legend>
        {locales.map((locale) => (
          <PreferenceOption
            key={locale}
            name="locale"
            value={locale}
            lang={locale}
            active={locale === current}
          >
            <span aria-hidden="true">{LABELS[locale]}</span>
            <span className="sr-only">{t(locale)}</span>
          </PreferenceOption>
        ))}
      </fieldset>
    </form>
  );
}
