"use client";

import { useTranslations } from "next-intl";
import type { TechnicianOut } from "@aeris/api-client/model";
import { FilterMenu } from "@/components/manager/FilterMenu";
import { resolveTechnician, type WorkOrderFilter } from "@/lib/manager-work-orders";
import { listUrl, type ListFilters } from "@/lib/manager-work-orders-search";

type Props = Readonly<{
  technicians: readonly TechnicianOut[];
  estado: WorkOrderFilter;
  filters: ListFilters;
}>;

// Filtro por técnico. «Todos» y los técnicos activos, en el orden de la API.
export function TechnicianFilterMenu({ technicians, estado, filters }: Props) {
  const t = useTranslations("WorkOrders.manager");
  const selected = resolveTechnician(filters.technicianId, technicians);
  const names = {
    none: t("technicianFilter.all"),
    // La URL puede traer un técnico ya desactivado.
    unavailable: t("technician.unavailable"),
  };
  const href = (technicianId: string | null) => listUrl(estado, { ...filters, technicianId });

  return (
    <FilterMenu
      align="end"
      label={t("technicianFilter.label")}
      buttonText={t("technicianFilter.button", {
        name: selected.kind === "found" ? selected.name : names[selected.kind],
      })}
      options={[
        { key: "all", href: href(null), text: t("technicianFilter.all"), active: filters.technicianId === null },
        ...technicians.map(({ id, name }) => ({
          key: id,
          href: href(id),
          text: name,
          active: filters.technicianId === id,
        })),
      ]}
    />
  );
}
