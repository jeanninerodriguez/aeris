import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Pagination } from "@/components/forms/Pagination";
import { ButtonLink } from "@/components/Button";
import { ItemCard } from "@/components/manager/ItemCard";
import { PageHeader } from "@/components/manager/PageHeader";
import { getCustomerPage } from "@/lib/api-server";
import { clampPage, pageCount, parsePage } from "@/lib/pagination";

export const dynamic = "force-dynamic";

export default async function CustomersPage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ page?: string | string[] }> }>) {
  const t = await getTranslations("Customers");
  const common = await getTranslations("Common");
  const requested = parsePage((await searchParams).page);
  const data = await getCustomerPage(requested);

  // Una página pasada de la última (por ejemplo tras borrar datos) lleva a la última.
  const page = clampPage(requested, data.total);
  if (page !== requested) redirect(`/manager/customers?page=${page}`);

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 md:px-8">
      <PageHeader
        title={t("title")}
        backHref="/manager"
        backLabel={common("backToPanel")}
        action={<ButtonLink href="/manager/customers/new">{t("new")}</ButtonLink>}
      />
      {data.items.length === 0 ? (
        <p className="mt-6 text-ink-muted">{t("empty")}</p>
      ) : (
        <ul className="mt-6 space-y-3">
          {data.items.map((customer) => (
            <ItemCard
              key={customer.id}
              href={`/manager/customers/${customer.id}`}
              title={customer.name}
              lines={[t(`type.${customer.type}`), customer.tax_id, customer.contact_email]}
            />
          ))}
        </ul>
      )}
      <Pagination basePath="/manager/customers" page={page} pageCount={pageCount(data.total)} />
    </main>
  );
}
