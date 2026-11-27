import { getTranslations } from "next-intl/server";
import { getCurrentTheme } from "@/i18n/theme";
import { LocaleSwitch } from "./LocaleSwitch";
import { ThemeSwitch } from "./ThemeSwitch";

const GROUP_CLASS = [
  "mt-4 flex w-full max-w-100 flex-wrap items-center justify-center gap-x-6 gap-y-1",
  "text-body-sm text-ink-muted",
].join(" ");

// Preferencias de la pantalla de acceso (tema e idioma), discretas y centradas bajo el cuadro. El
// tema guardado ya se aplica en el layout raíz.
export async function LoginPreferences() {
  const t = await getTranslations("Login.preferences");
  const theme = await getCurrentTheme();

  return (
    <div
      role="group"
      aria-label={t("group")}
      className={GROUP_CLASS}
    >
      <ThemeSwitch theme={theme} label={t("darkTheme")} />
      <LocaleSwitch />
    </div>
  );
}
