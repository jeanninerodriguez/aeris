import { getTranslations } from "next-intl/server";
import { EquipmentForm } from "@/components/forms/EquipmentForm";
import { PageHeader } from "@/components/manager/PageHeader";
import { getInstallation } from "@/lib/api-server";

export const dynamic = "force-dynamic";

export default async function NewEquipmentPage({ params }: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  // Comprueba en el servidor que la instalación existe (y es de la empresa) antes de pintar el formulario.
  const installation = await getInstallation(id);
  const t = await getTranslations("Equipment");
  const common = await getTranslations("Common");

  return (
    <main className="mx-auto max-w-xl px-4 py-8 md:px-8">
      <PageHeader
        title={t("newTitle")}
        backHref={`/manager/installations/${installation.id}`}
        backLabel={common("backToInstallation")}
      />
      <p className="mt-1 text-body-sm text-ink-muted">{t("forInstallation", { name: installation.name })}</p>
      <EquipmentForm installationId={installation.id} />
    </main>
  );
}
