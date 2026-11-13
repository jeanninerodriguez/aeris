import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import en from "../../../messages/en.json";
import es from "../../../messages/es.json";

export const catalogs = { es, en } as const;

// Pinta con los catálogos reales (no con textos de prueba).
export function renderIntl(ui: ReactElement, locale: "es" | "en" = "es") {
  return render(
    <NextIntlClientProvider locale={locale} messages={catalogs[locale]} timeZone="Europe/Madrid">
      {ui}
    </NextIntlClientProvider>,
  );
}
