import { getTranslations } from "next-intl/server";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { LoginForm } from "@/components/LoginForm";
import { Logo } from "@/components/Logo";
import { redirectIfSignedIn } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  await redirectIfSignedIn();
  const t = await getTranslations("Login");

  return (
    <main className="flex flex-col items-center px-4 py-6 md:py-10">
      {/* Provisional hasta A4: el selector de idioma sale de la cabecera global. */}
      <div className="mb-6 w-full max-w-100">
        <div className="ml-auto w-32">
          <LocaleSwitcher hideLegend />
        </div>
      </div>
      <div className="w-full max-w-100 rounded-lg border border-line bg-surface-raised p-6 md:p-8">
        <div className="text-center">
          <Logo label={t("logoLabel")} />
          <h1 className="mt-4 font-heading text-xl font-semibold">{t("title")}</h1>
          <p className="mt-1 text-body-sm text-ink-muted">{t("tagline")}</p>
        </div>
        <LoginForm />
        <p className="mt-6 text-center text-caption text-ink-muted">{t("footer")}</p>
      </div>
    </main>
  );
}
