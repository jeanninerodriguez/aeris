import Link from "next/link";
import { useTranslations } from "next-intl";
import type { TechnicianOut, WorkOrderListItem } from "@aeris/api-client/model";
import { Pagination } from "@/components/forms/Pagination";
import { AddButtonLink } from "@/components/manager/AddButtonLink";
import { CARD_LINK_CLASS } from "@/components/manager/card-styles";
import { ClearFiltersLink, EmptyList, FilterRow, ResultsStatus } from "@/components/manager/ListFilterParts";
import { PageHeader } from "@/components/manager/PageHeader";
import { TechnicianFilterMenu } from "@/components/manager/TechnicianFilterMenu";
import { WorkOrderSearchForm } from "@/components/manager/WorkOrderSearchForm";
import { WorkOrderStatusMenu } from "@/components/manager/WorkOrderStatusMenu";
import { StatusBadge } from "@/components/StatusBadge";
import { WorkOrderNumber } from "@/components/WorkOrderNumber";
import { formatDate } from "@/lib/format-date";
import { filterCount, listStatusKey, type WorkOrderFilter, type WorkOrderTotals } from "@/lib/manager-work-orders";
import { hasFilters, LIST_PATH, listQuery, listUrl, NO_FILTERS, type ListFilters } from "@/lib/manager-work-orders-search";
import { statusTone } from "@/lib/my-work-orders";
import { pageCount } from "@/lib/pagination";

type Props = {
  items: readonly WorkOrderListItem[];
  totals: WorkOrderTotals;
  technicians: readonly TechnicianOut[];
  filter: WorkOrderFilter;
  filters: ListFilters;
  page: number;
};

function WorkOrderRow({ workOrder }: Readonly<{ workOrder: WorkOrderListItem }>) {
  const t = useTranslations("WorkOrders");
  return (
    <li>
      <Link href={`/manager/work-orders/${workOrder.id}`} className={CARD_LINK_CLASS}>
        <WorkOrderNumber id={workOrder.id} />
        <span className="block font-semibold break-words">{workOrder.customer_name}</span>
        {workOrder.installation_city && (
          <span data-city className="block text-body-sm text-ink-muted break-words">{workOrder.installation_city}</span>
        )}
        <span className="mt-2 block">
          <StatusBadge tone={statusTone(workOrder.status)}>{t(listStatusKey(workOrder.status))}</StatusBadge>{" "}
          <span data-date className="text-body-sm font-medium tabular-nums text-ink-muted">
            {workOrder.scheduled_date ? formatDate(workOrder.scheduled_date) : t("manager.noDate")}
          </span>
        </span>
      </Link>
    </li>
  );
}

// Listado de las OT de la empresa (gerente y admin), filtrado por estado, búsqueda y técnico.
export function ManagerWorkOrdersView({ items, totals, technicians, filter, filters, page }: Readonly<Props>) {
  const t = useTranslations("WorkOrders.manager");
  const filtered = hasFilters(filters);
  const total = filterCount(filter, totals);
  const emptyFiltered = filtered && items.length === 0;
  const clearFilters = <ClearFiltersLink href={listUrl(filter, NO_FILTERS)} label={t("clearFilters")} />;
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 md:px-8">
      <PageHeader
        title={t("title")}
        action={<AddButtonLink href="/manager/work-orders/new" label={t("newWorkOrder")} />}
      />
      <FilterRow>
        <WorkOrderSearchForm estado={filter} filters={filters} />
        <WorkOrderStatusMenu active={filter} totals={totals} filters={filters} />
        <TechnicianFilterMenu technicians={technicians} estado={filter} filters={filters} />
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
          {items.map((workOrder) => (
            <WorkOrderRow key={workOrder.id} workOrder={workOrder} />
          ))}
        </ul>
      )}
      <Pagination
        basePath={LIST_PATH}
        page={page}
        pageCount={pageCount(total)}
        query={listQuery(filter, filters)}
      />
    </main>
  );
}
