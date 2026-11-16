import { useTranslations } from "next-intl";
import type { WorkOrderListItem } from "@aeris/api-client/model";
import { Pagination } from "@/components/forms/Pagination";
import type { WorkOrderGroup } from "@/lib/my-work-orders";
import { WorkOrderCard } from "./WorkOrderCard";

type MyWorkOrdersListProps = {
  // «Hoy» de Madrid devuelto por groupMyWorkOrders.
  today: string;
  groups: WorkOrderGroup[];
  // Ya recortada a la página actual.
  pendingApproval: { items: WorkOrderListItem[]; page: number; pageCount: number };
  truncated: boolean;
};

export function MyWorkOrdersList({ today, groups, pendingApproval, truncated }: Readonly<MyWorkOrdersListProps>) {
  const t = useTranslations("Technician");
  const isEmpty = groups.length === 0 && pendingApproval.items.length === 0;

  return (
    <div>
      <h1 className="font-heading text-2xl font-bold break-words md:text-3xl">{t("title")}</h1>

      {truncated && (
        <div
          role="status"
          className="mt-4 rounded-md border border-estado-aviso bg-estado-aviso-fondo p-3 text-body-sm text-estado-aviso"
        >
          {t("truncated")}
        </div>
      )}

      {isEmpty && <p className="mt-6 text-ink-muted">{t("empty")}</p>}

      {groups.map((group) => (
        <section key={group.key} className="mt-6">
          <h2 className="font-heading text-lg font-semibold">{t(`groups.${group.key}`)}</h2>
          <ul className="mt-3 space-y-3">
            {group.items.map((workOrder) => (
              <WorkOrderCard key={workOrder.id} workOrder={workOrder} today={today} overdue={group.key === "overdue"} />
            ))}
          </ul>
        </section>
      ))}

      {pendingApproval.items.length > 0 && (
        <section className="mt-8">
          <h2 className="font-heading text-lg font-semibold">{t("pendingApproval.title")}</h2>
          <p className="mt-1 text-body-sm text-ink-muted">{t("pendingApproval.hint")}</p>
          <ul className="mt-3 space-y-3">
            {pendingApproval.items.map((workOrder) => (
              <WorkOrderCard key={workOrder.id} workOrder={workOrder} today={today} />
            ))}
          </ul>
          <Pagination
            basePath="/technician"
            page={pendingApproval.page}
            pageCount={pendingApproval.pageCount}
          />
        </section>
      )}
    </div>
  );
}
