import Link from "next/link";
import { useTranslations } from "next-intl";
import type { WorkOrderListItem } from "@aeris/api-client/model";
import { Pagination } from "@/components/forms/Pagination";
import { AddButtonLink } from "@/components/manager/AddButtonLink";
import { CARD_LINK_CLASS } from "@/components/manager/card-styles";
import { PageHeader } from "@/components/manager/PageHeader";
import { WorkOrderStatusMenu } from "@/components/manager/WorkOrderStatusMenu";
import { StatusBadge } from "@/components/StatusBadge";
import { WorkOrderNumber } from "@/components/WorkOrderNumber";
import { formatDate } from "@/lib/format-date";
import { filterCount, listStatusKey, type WorkOrderFilter, type WorkOrderTotals } from "@/lib/manager-work-orders";
import { statusTone } from "@/lib/my-work-orders";
import { pageCount } from "@/lib/pagination";

type Props = {
  items: readonly WorkOrderListItem[];
  totals: WorkOrderTotals;
  filter: WorkOrderFilter;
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

// Listado de las OT de la empresa (gerente y admin), filtrado por estado.
export function ManagerWorkOrdersView({ items, totals, filter, page }: Readonly<Props>) {
  const t = useTranslations("WorkOrders.manager");
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 md:px-8">
      <PageHeader
        title={t("title")}
        action={<AddButtonLink href="/manager/work-orders/new" label={t("newWorkOrder")} />}
      />
      <WorkOrderStatusMenu active={filter} totals={totals} />
      {items.length === 0 ? (
        <p className="mt-6 text-ink-muted">{t("empty")}</p>
      ) : (
        <ul className="mt-6 space-y-3">
          {items.map((workOrder) => (
            <WorkOrderRow key={workOrder.id} workOrder={workOrder} />
          ))}
        </ul>
      )}
      <Pagination
        basePath="/manager/work-orders"
        page={page}
        pageCount={pageCount(filterCount(filter, totals))}
        query={{ estado: filter }}
      />
    </main>
  );
}
