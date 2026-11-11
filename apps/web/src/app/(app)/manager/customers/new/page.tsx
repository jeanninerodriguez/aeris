import { getTranslations } from "next-intl/server";
import { CustomerForm } from "@/components/forms/CustomerForm";
import { PageHeader } from "@/components/manager/PageHeader";

export default async function NewCustomerPage() {
  const t = await getTranslations("Customers");
  const common = await getTranslations("Common");

  return (
    <main className="mx-auto max-w-xl px-4 py-8 md:px-8">
      <PageHeader title={t("newTitle")} backHref="/manager/customers" backLabel={common("backToCustomers")} />
      <CustomerForm />
    </main>
  );
}
