"use client";

import { useTranslations } from "next-intl";
import { ListSearchForm } from "@/components/manager/ListSearchForm";
import type { WorkOrderFilter } from "@/lib/manager-work-orders";
import { LIST_PATH, listUrl, parseSearch, type ListFilters } from "@/lib/manager-work-orders-search";

type Props = Readonly<{ estado: WorkOrderFilter; filters: ListFilters }>;

// Búsqueda por Nº de OT o cliente. Conserva el estado y el técnico.
export function WorkOrderSearchForm({ estado, filters }: Props) {
  const t = useTranslations("WorkOrders.manager.search");
  const hiddenFields: Record<string, string> = { estado };
  if (filters.technicianId !== null) hiddenFields.tecnico = filters.technicianId;

  function urlFor(searchText: string) {
    const search = parseSearch(searchText);
    return search.kind === "invalid" ? null : listUrl(estado, { ...filters, searchText, search });
  }

  return (
    <ListSearchForm
      action={LIST_PATH}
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
