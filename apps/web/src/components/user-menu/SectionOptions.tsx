import { useLocale, useTranslations } from "next-intl";
import { locales, themes, type Theme } from "@/i18n/config";
import { MonitorIcon, MoonIcon, SunIcon } from "../icons";
import { MenuRow } from "./MenuRow";

export type Section = "locale" | "theme";

export const THEME_ICONS: Record<Theme, () => React.JSX.Element> = {
  light: SunIcon,
  dark: MoonIcon,
  system: MonitorIcon,
};

// Orden en el que se ofrecen los temas: Claro, Oscuro y Sistema.
const THEME_ORDER: readonly Theme[] = [...themes.filter((theme) => theme !== "system"), "system"];

type Props = Readonly<{
  section: Section;
  theme: Theme;
  onSelect: (section: Section, value: string) => void;
}>;

// Opciones de un submenú. La activa lleva aria-checked y un ✓ a la vista.
export function SectionOptions({ section, theme, onSelect }: Props) {
  const t = useTranslations("UserMenu");
  const themeText = useTranslations("Header.theme");
  const locale = useLocale();
  const options =
    section === "locale"
      ? locales.map((value) => ({ value, label: t(`languages.${value}`), lang: value, Icon: null }))
      : THEME_ORDER.map((value) => ({
          value,
          label: themeText(value),
          lang: undefined,
          Icon: THEME_ICONS[value],
        }));
  const current: string = section === "locale" ? locale : theme;

  return options.map(({ value, label, lang, Icon }) => {
    const checked = value === current;
    return (
      <MenuRow
        key={value}
        role="menuitemradio"
        aria-checked={checked}
        icon={Icon ? <Icon /> : null}
        onClick={() => onSelect(section, value)}
      >
        <span lang={lang} className={checked ? "font-semibold" : undefined}>
          {label}
        </span>
        {checked && (
          <span aria-hidden="true" className="ml-auto font-semibold text-link">
            ✓
          </span>
        )}
      </MenuRow>
    );
  });
}
