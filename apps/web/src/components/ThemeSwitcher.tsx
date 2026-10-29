import { getTranslations } from "next-intl/server";
import { setTheme } from "@/i18n/actions";
import { themes } from "@/i18n/config";
import { getCurrentTheme } from "@/i18n/theme";
import { PreferenceOption } from "./PreferenceOption";

export async function ThemeSwitcher() {
  const t = await getTranslations("Header.theme");
  const current = await getCurrentTheme();

  return (
    <form action={setTheme}>
      <fieldset className="flex flex-wrap items-center gap-2">
        <legend className="sr-only">{t("legend")}</legend>
        {themes.map((theme) => (
          <PreferenceOption key={theme} name="theme" value={theme} active={theme === current}>
            {t(theme)}
          </PreferenceOption>
        ))}
      </fieldset>
    </form>
  );
}
