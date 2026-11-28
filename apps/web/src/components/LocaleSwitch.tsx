import { getLocale, getTranslations } from "next-intl/server";
import { setLocale } from "@/i18n/actions";
import { SwitchControl } from "./SwitchControl";

// Interruptor de idioma del login y del menú de usuario: activado significa «interfaz en inglés». El nombre accesible
// no cambia con el estado.
export async function LocaleSwitch() {
  const t = await getTranslations("Login.preferences");
  const english = (await getLocale()) === "en";

  return (
    <form action={setLocale}>
      <SwitchControl
        name="locale"
        value={english ? "es" : "en"}
        checked={english}
        startLabel="ES"
        endLabel="EN"
        ariaLabel={t("english")}
      />
    </form>
  );
}
