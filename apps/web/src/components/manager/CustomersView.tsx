import { useTranslations } from "next-intl";
import type { CustomerOut } from "@aeris/api-client/model";
import { Pagination } from "@/components/forms/Pagination";
import { AddButtonLink } from "@/components/manager/AddButtonLink";
import { CustomerSearchForm } from "@/components/manager/CustomerSearchForm";
import { CustomerTypeMenu } from "@/components/manager/CustomerTypeMenu";
import { ItemCard } from "@/components/manager/ItemCard";
import { ClearFiltersLink, EmptyList, FilterRow, ResultsStatus } from "@/components/manager/ListFilterParts";
import { PageHeader } from "@/components/manager/PageHeader";
import {
  customerListQuery,
  CUSTOMERS_PATH,
  hasCustomerFilters,
  type CustomerFilters,
} from "@/lib/manager-customers-search";
import { pageCount } from "@/lib/pagination";

type Props = {
  items: readonly CustomerOut[];
  // Clientes que cumplen los filtros, en todas las páginas.
  total: number;
  filters: CustomerFilters;
  page: number;
};

// Listado de los clientes de la empresa (gerente y admin), con búsqueda y filtro por tipo.
export function CustomersView({ items, total, filters, page }: Readonly<Props>) {
  const t = useTranslations("Customers");
  const filtered = hasCustomerFilters(filters);
  const emptyFiltered = filtered && items.length === 0;
  const clearFilters = <ClearFiltersLink href={CUSTOMERS_PATH} label={t("clearFilters")} />;
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 md:px-8">
      <PageHeader
        title={t("title")}
        action={<AddButtonLink href="/manager/customers/new" label={t("new")} />}
      />
      <FilterRow>
        <CustomerSearchForm filters={filters} />
        <CustomerTypeMenu filters={filters} />
        {/* Sin resultados, el enlace va junto al mensaje de vacío. */}
        {filtered && !emptyFiltered && clearFilters}
      </FilterRow>
      <ResultsStatus message={filtered ? t("results", { count: total }) : ""} />
      {items.length === 0 ? (
        <EmptyList message={t(emptyFiltered ? "emptyFiltered" : "empty")}>
          {emptyFiltered && clearFilters}
        </EmptyList>
      ) : (
        <ul className="mt-6 space-y-3">
          {items.map((customer) => (
            <ItemCard
              key={customer.id}
              href={`/manager/customers/${customer.id}`}
              title={customer.name}
              lines={[t(`type.${customer.type}`), customer.tax_id, customer.contact_email]}
            />
          ))}
        </ul>
      )}
      <Pagination
        basePath={CUSTOMERS_PATH}
        page={page}
        pageCount={pageCount(total)}
        query={customerListQuery(filters)}
      />
    </main>
  );
}
