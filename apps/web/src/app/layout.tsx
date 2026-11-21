import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { Inter, Montserrat } from "next/font/google";
import { getCurrentTheme } from "@/i18n/theme";
import "./globals.css";

// Autoalojadas por next/font: se descargan al compilar, sin llamadas a Google en ejecución.
const titulos = Montserrat({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-titulos",
  display: "swap",
});

const texto = Inter({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  variable: "--font-texto",
  display: "swap",
});

// viewport-fit=cover: el contenido llega bajo el notch y la barra de inicio; las pantallas lo
// compensan con env(safe-area-inset-*).
export const viewport: Viewport = { viewportFit: "cover" };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata");
  return { title: t("title") };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const locale = await getLocale();
  const theme = await getCurrentTheme();

  return (
    <html
      lang={locale}
      data-theme={theme === "system" ? undefined : theme}
      className={`${titulos.variable} ${texto.variable}`}
    >
      <body className="min-h-screen antialiased">
        <NextIntlClientProvider>
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
