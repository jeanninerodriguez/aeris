import { getLocale, getTranslations } from "next-intl/server";
import { setLocale } from "@/i18n/actions";
import { locales } from "@/i18n/config";
import { SegmentedControl } from "./SegmentedControl";

// El nombre de cada idioma se muestra en su propio idioma (lang propio por opción).
const LABELS = { es: "ES", en: "EN" } as const;

export async function LocaleSwitcher({ hideLegend = false }: Readonly<{ hideLegend?: boolean }>) {
  const t = await getTranslations("Header.language");
  const current = await getLocale();

  return (
    <SegmentedControl
      name="locale"
      legend={t("legend")}
      hideLegend={hideLegend}
      current={current}
      action={setLocale}
      options={locales.map((locale) => ({
        value: locale,
        label: LABELS[locale],
        srLabel: t(locale),
        lang: locale,
      }))}
    />
  );
}
