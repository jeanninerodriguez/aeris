import { getTranslations } from "next-intl/server";
import { BrandLogo } from "@/components/BrandIcon";
import { LoginBackdrop } from "@/components/LoginBackdrop";
import { LoginForm } from "@/components/LoginForm";
import { LoginPreferences } from "@/components/LoginPreferences";
import { redirectIfSignedIn } from "@/lib/session";

export const dynamic = "force-dynamic";

// Márgenes de la pantalla, sumando el área de seguridad del móvil en los cuatro lados.
const MAIN_CLASS = [
  "flex flex-col items-center",
  "pt-[calc(1.5rem+env(safe-area-inset-top))]",
  "pr-[max(1rem,env(safe-area-inset-right))]",
  "pb-[calc(1.5rem+env(safe-area-inset-bottom))]",
  "pl-[max(1rem,env(safe-area-inset-left))]",
  "md:pt-[calc(2.5rem+env(safe-area-inset-top))]",
  "md:pb-[calc(2.5rem+env(safe-area-inset-bottom))]",
].join(" ");

export default async function LoginPage() {
  await redirectIfSignedIn();
  const t = await getTranslations("Login");

  return (
    // El fondo decorativo es hermano de <main>: dos franjas en los bordes que no llegan a la tarjeta.
    <div className="relative flex min-h-dvh flex-col">
      <main className={MAIN_CLASS}>
        {/* login-card: en oscuro la tarjeta es carbon, el fondo incrustado del logo B (globals.css). */}
        <div className="login-card w-full max-w-100 rounded-lg border border-line bg-surface-raised p-6 md:p-8">
          <BrandLogo label={t("logoLabel")} />
          <div className="mt-2 text-center">
            <h1 className="font-heading text-xl font-semibold">{t("title")}</h1>
            <p className="mt-1 text-body-sm text-ink-muted">{t("tagline")}</p>
          </div>
          <LoginForm />
          <p className="mt-6 text-center text-caption text-ink-muted">{t("footer")}</p>
          <hr className="mt-4 border-t border-line" />
          <LoginPreferences />
        </div>
      </main>
      <LoginBackdrop />
    </div>
  );
}
