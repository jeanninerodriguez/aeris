import { getTranslations } from "next-intl/server";
import { setTheme } from "@/i18n/actions";
import { themes, type Theme } from "@/i18n/config";
import { getCurrentTheme } from "@/i18n/theme";
import { MonitorIcon, MoonIcon, SunIcon } from "./icons";
import { SegmentedControl } from "./SegmentedControl";

const ICONS: Record<Theme, () => React.JSX.Element> = {
  system: MonitorIcon,
  light: SunIcon,
  dark: MoonIcon,
};

// Selector de tema del menú de usuario: las tres opciones en una fila, solo con icono (el nombre va en
// aria-label y en el tooltip).
export async function ThemeSwitcher() {
  const t = await getTranslations("Header.theme");
  const current = await getCurrentTheme();

  return (
    <SegmentedControl
      name="theme"
      legend={t("legend")}
      current={current}
      action={setTheme}
      inline
      options={themes.map((theme) => {
        const Icon = ICONS[theme];
        return { value: theme, label: t(theme), icon: <Icon />, iconOnly: true };
      })}
    />
  );
}
