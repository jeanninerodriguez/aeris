import { getTranslations } from "next-intl/server";
import { BrandLogo } from "@/components/BrandIcon";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { LoginForm } from "@/components/LoginForm";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { redirectIfSignedIn } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  await redirectIfSignedIn();
  const t = await getTranslations("Login");

  return (
    <main className="flex flex-col items-center pt-[calc(1.5rem+env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-6 pl-[max(1rem,env(safe-area-inset-left))] md:pt-[calc(2.5rem+env(safe-area-inset-top))] md:pb-10">
      {/* Preferencias de la pantalla de acceso: idioma y tema (el tema guardado ya se aplica en el layout raíz). */}
      <div className="mb-6 flex w-full max-w-100 justify-end gap-3">
        <div className="w-32">
          <LocaleSwitcher hideLegend />
        </div>
        <div className="w-40">
          <ThemeSwitcher variant="icons" />
        </div>
      </div>
      {/* Logo sobre el fondo de la página (A en claro, B en oscuro), fuera de la tarjeta. */}
      <BrandLogo label={t("logoLabel")} />
      <div className="mt-2 w-full max-w-100 rounded-lg border border-line bg-surface-raised p-6 md:p-8">
        <div className="text-center">
          <h1 className="font-heading text-xl font-semibold">{t("title")}</h1>
          <p className="mt-1 text-body-sm text-ink-muted">{t("tagline")}</p>
        </div>
        <LoginForm />
        <p className="mt-6 text-center text-caption text-ink-muted">{t("footer")}</p>
      </div>
    </main>
  );
}
