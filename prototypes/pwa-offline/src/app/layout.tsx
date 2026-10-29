import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { SwRegister } from "./SwRegister";
import "./globals.css";

export const metadata: Metadata = {
  title: "Aeris offline (prototipo)",
  description: "Prototipo desechable con datos ficticios.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icon-192.png",
    apple: "/apple-touch-icon.png",
  },
  appleWebApp: { capable: true, title: "Aeris offline", statusBarStyle: "default" },
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#14324f",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body>
        {children}
        <SwRegister />
      </body>
    </html>
  );
}
