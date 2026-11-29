"use client";

import { useFormatter, useTranslations } from "next-intl";
import { FilterMenu } from "@/components/manager/FilterMenu";
import {
  filterCount,
  listStatusKey,
  WORK_ORDER_FILTERS,
  type WorkOrderFilter,
  type WorkOrderTotals,
} from "@/lib/manager-work-orders";
import { listUrl, NO_FILTERS, type ListFilters } from "@/lib/manager-work-orders-search";

// Texto de cada opción, relativo a WorkOrders.
const LABELS = {
  abiertas: "manager.filterOpen",
  pendientes: listStatusKey("pending"),
  asignadas: listStatusKey("assigned"),
  "en-ejecucion": listStatusKey("in_progress"),
  "pendientes-aprobacion": listStatusKey("pending_approval"),
  finalizadas: listStatusKey("completed"),
  canceladas: listStatusKey("cancelled"),
  todas: "manager.filterAll",
} as const satisfies Record<WorkOrderFilter, string>;

// Filtro por estado. Elegir otro conserva la búsqueda y el técnico y vuelve a la página 1.
export function WorkOrderStatusMenu({
  active,
  totals,
  filters = NO_FILTERS,
}: Readonly<{ active: WorkOrderFilter; totals: WorkOrderTotals; filters?: ListFilters }>) {
  const t = useTranslations("WorkOrders");
  const format = useFormatter();

  const values = (slug: WorkOrderFilter) => ({
    label: t(LABELS[slug]),
    count: format.number(filterCount(slug, totals)),
  });

  return (
    <FilterMenu
      label={t("manager.filterLabel")}
      buttonText={t("manager.filterButton", values(active))}
      options={WORK_ORDER_FILTERS.map(({ slug }) => ({
        key: slug,
        href: listUrl(slug, filters),
        text: t("manager.filterOption", values(slug)),
        active: active === slug,
      }))}
    />
  );
}
