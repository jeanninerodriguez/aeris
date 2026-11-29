"use client";

import { useTranslations } from "next-intl";
import { ListSearchForm } from "@/components/manager/ListSearchForm";
import {
  customerListUrl,
  CUSTOMERS_PATH,
  parseCustomerSearch,
  TYPE_SLUGS,
  type CustomerFilters,
} from "@/lib/manager-customers-search";

// Búsqueda por nombre o NIF. Conserva el tipo.
export function CustomerSearchForm({ filters }: Readonly<{ filters: CustomerFilters }>) {
  const t = useTranslations("Customers.search");
  const hiddenFields: Record<string, string> = {};
  if (filters.type !== null) hiddenFields.tipo = TYPE_SLUGS[filters.type];

  function urlFor(searchText: string) {
    const search = parseCustomerSearch(searchText);
    return search.kind === "invalid" ? null : customerListUrl({ ...filters, searchText, search });
  }

  return (
    <ListSearchForm
      action={CUSTOMERS_PATH}
      label={t("label")}
      submitLabel={t("submit")}
      invalidMessage={t("invalid")}
      searchText={filters.searchText}
      invalid={filters.search.kind === "invalid"}
      urlFor={urlFor}
      hiddenFields={hiddenFields}
    />
  );
}
