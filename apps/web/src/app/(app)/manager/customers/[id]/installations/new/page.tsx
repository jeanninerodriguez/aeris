import { getTranslations } from "next-intl/server";
import { InstallationForm } from "@/components/forms/InstallationForm";
import { PageHeader } from "@/components/manager/PageHeader";
import { getCustomer } from "@/lib/api-server";

export const dynamic = "force-dynamic";

export default async function NewInstallationPage({ params }: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  // Comprueba en el servidor que el cliente existe (y es de la empresa) antes de pintar el formulario.
  const customer = await getCustomer(id);
  const t = await getTranslations("Installations");
  const common = await getTranslations("Common");

  return (
    <main className="mx-auto max-w-xl px-4 py-8 md:px-8">
      <PageHeader
        title={t("newTitle")}
        backHref={`/manager/customers/${customer.id}`}
        backLabel={common("backToCustomer")}
      />
      <p className="mt-1 text-body-sm text-ink-muted">{t("forCustomer", { name: customer.name })}</p>
      <InstallationForm customerId={customer.id} />
    </main>
  );
}
