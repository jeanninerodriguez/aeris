import { getTranslations } from "next-intl/server";
import { setTheme } from "@/i18n/actions";
import { themes } from "@/i18n/config";
import { getCurrentTheme } from "@/i18n/theme";
import { SegmentedControl } from "./SegmentedControl";

export async function ThemeSwitcher() {
  const t = await getTranslations("Header.theme");
  const current = await getCurrentTheme();

  return (
    <SegmentedControl
      name="theme"
      legend={t("legend")}
      current={current}
      action={setTheme}
      options={themes.map((theme) => ({ value: theme, label: t(theme) }))}
    />
  );
}
