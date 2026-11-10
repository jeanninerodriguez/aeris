import { getTranslations } from "next-intl/server";
import { requireArea } from "@/lib/session";

// Inicio provisional: solo permite probar las guardas por rol. Sin pantallas de negocio.
export default async function TechnicianHome() {
  const session = await requireArea("technician");
  const t = await getTranslations("Placeholder.technician");

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 md:px-8">
      <h1 className="font-heading text-3xl font-bold md:text-4xl">{t("title")}</h1>
      <p className="mt-2 text-body-sm text-ink-muted">{t("intro", { name: session.user.name })}</p>
    </main>
  );
}
