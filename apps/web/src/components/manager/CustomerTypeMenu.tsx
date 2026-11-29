"use client";

import { useTranslations } from "next-intl";
import { FilterMenu } from "@/components/manager/FilterMenu";
import {
  CUSTOMER_TYPES,
  customerListUrl,
  TYPE_SLUGS,
  type CustomerFilters,
  type CustomerType,
} from "@/lib/manager-customers-search";

// Filtro por tipo de cliente. Elegir otro conserva la búsqueda y vuelve a la página 1.
export function CustomerTypeMenu({ filters }: Readonly<{ filters: CustomerFilters }>) {
  const t = useTranslations("Customers");
  const name = (type: CustomerType | null) => (type === null ? t("typeFilter.all") : t(`type.${type}`));

  return (
    <FilterMenu
      label={t("typeFilter.label")}
      buttonText={t("typeFilter.button", { name: name(filters.type) })}
      options={[null, ...CUSTOMER_TYPES].map((type) => ({
        key: type === null ? "all" : TYPE_SLUGS[type],
        href: customerListUrl({ ...filters, type }),
        text: name(type),
        active: filters.type === type,
      }))}
    />
  );
}
