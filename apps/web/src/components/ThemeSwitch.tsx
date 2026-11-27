"use client";

import { useSyncExternalStore } from "react";
import { setTheme } from "@/i18n/actions";
import type { Theme } from "@/i18n/config";
import { SwitchControl } from "./SwitchControl";

const DARK_QUERY = "(prefers-color-scheme: dark)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(DARK_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}
const getSystemDark = (): boolean | null => window.matchMedia(DARK_QUERY).matches;
// En el servidor (y al hidratar) el tema del sistema no se conoce.
const getServerSystemDark = (): boolean | null => null;

type ThemeSwitchProps = {
  // Preferencia guardada. El interruptor muestra el tema efectivo y guarda «light» o «dark»;
  // «system» se vuelve a elegir en el menú de usuario.
  theme: Theme;
  label: string;
};

export function ThemeSwitch({ theme, label }: Readonly<ThemeSwitchProps>) {
  const systemDark = useSyncExternalStore(subscribe, getSystemDark, getServerSystemDark);
  const dark = theme === "system" ? systemDark : theme === "dark";
  const control = (checked: boolean) => (
    <SwitchControl
      name="theme"
      value={checked ? "light" : "dark"}
      checked={checked}
      startLabel={label}
    />
  );

  return (
    <form action={setTheme}>
      {dark === null ? (
        // Con «Sistema» y antes de hidratar van las dos versiones y el CSS (globals.css) deja una:
        // la otra queda con display:none, también fuera del árbol de accesibilidad.
        <>
          <span className="theme-if-light">{control(false)}</span>
          <span className="theme-if-dark">{control(true)}</span>
        </>
      ) : (
        control(dark)
      )}
    </form>
  );
}
