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

// «icons»: compacto, solo iconos (login). «menu»: icono + texto (menú de usuario).
export async function ThemeSwitcher({ variant = "menu" }: Readonly<{ variant?: "icons" | "menu" }>) {
  const t = await getTranslations("Header.theme");
  const current = await getCurrentTheme();
  const iconOnly = variant === "icons";

  return (
    <SegmentedControl
      name="theme"
      legend={t("legend")}
      hideLegend={iconOnly}
      current={current}
      action={setTheme}
      options={themes.map((theme) => {
        const Icon = ICONS[theme];
        return { value: theme, label: t(theme), icon: <Icon />, iconOnly };
      })}
    />
  );
}
