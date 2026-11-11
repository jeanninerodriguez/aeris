import { getTranslations } from "next-intl/server";
import { ButtonLink } from "@/components/Button";
import { DetailList } from "@/components/manager/DetailList";
import { ItemCard } from "@/components/manager/ItemCard";
import { PageHeader } from "@/components/manager/PageHeader";
import { CHILD_LIMIT, getCustomer, getInstallationsOfCustomer } from "@/lib/api-server";

export const dynamic = "force-dynamic";

export default async function CustomerPage({ params }: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  const [customer, installations] = await Promise.all([
    getCustomer(id),
    getInstallationsOfCustomer(id),
  ]);
  const t = await getTranslations("Customers");
  const i = await getTranslations("Installations");
  const common = await getTranslations("Common");

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 md:px-8">
      <PageHeader title={customer.name} backHref="/manager/customers" backLabel={common("backToCustomers")} />
      <DetailList
        items={[
          { label: t("fields.type"), value: t(`type.${customer.type}`) },
          { label: t("fields.tax_id"), value: customer.tax_id },
          { label: t("fields.contact_name"), value: customer.contact_name },
          { label: t("fields.contact_phone"), value: customer.contact_phone },
          { label: t("fields.contact_email"), value: customer.contact_email },
          { label: t("fields.report_language"), value: t(`language.${customer.report_language}`) },
        ]}
      />

      <section aria-labelledby="installations-title" className="mt-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="installations-title" className="font-heading text-xl font-semibold">
            {i("title")}
          </h2>
          <ButtonLink href={`/manager/customers/${customer.id}/installations/new`}>{i("new")}</ButtonLink>
        </div>
        {installations.items.length === 0 ? (
          <p className="mt-4 text-ink-muted">{i("empty")}</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {installations.items.map((installation) => (
              <ItemCard
                key={installation.id}
                href={`/manager/installations/${installation.id}`}
                title={installation.name}
                lines={[installation.address_line, i(`buildingUse.${installation.building_use}`)]}
              />
            ))}
          </ul>
        )}
        {installations.total > installations.items.length && (
          <p className="mt-3 text-body-sm text-ink-muted">{common("showingFirst", { count: CHILD_LIMIT })}</p>
        )}
      </section>
    </main>
  );
}
