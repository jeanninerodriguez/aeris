import type { Metadata } from "next";
import { Inter, Montserrat } from "next/font/google";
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

export const metadata: Metadata = {
  title: "Aeris",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // TODO(T08): el idioma fijo "es" es provisional; se sustituye con next-intl
    // antes de cerrar T08.
    <html lang="es" className={`${titulos.variable} ${texto.variable}`}>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
