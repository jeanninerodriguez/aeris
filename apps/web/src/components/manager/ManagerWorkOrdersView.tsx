import Link from "next/link";
import { useTranslations } from "next-intl";
import type { TechnicianOut, WorkOrderListItem, WorkOrderPage } from "@aeris/api-client/model";
import { ButtonLink } from "@/components/Button";
import { Pagination } from "@/components/forms/Pagination";
import { PageHeader } from "@/components/manager/PageHeader";
import { WorkOrderStatusFilter } from "@/components/manager/WorkOrderStatusFilter";
import { StatusBadge } from "@/components/StatusBadge";
import { WorkOrderNumber } from "@/components/WorkOrderNumber";
import { formatDate } from "@/lib/format-date";
import {
  resolveTechnician,
  type WorkOrderStatusFilter as Status,
} from "@/lib/manager-work-orders";
import { statusTone } from "@/lib/my-work-orders";
import { pageCount } from "@/lib/pagination";

type Props = {
  data: WorkOrderPage;
  technicians: readonly TechnicianOut[];
  status: Status | null;
  page: number;
};

function TechnicianText({ id, technicians }: Readonly<{ id: string | null; technicians: readonly TechnicianOut[] }>) {
  const t = useTranslations("WorkOrders.manager");
  const technician = resolveTechnician(id, technicians);
  return <>{technician.kind === "found" ? technician.name : t(`technician.${technician.kind}`)}</>;
}

function WorkOrderRow({
  workOrder,
  technicians,
}: Readonly<{ workOrder: WorkOrderListItem; technicians: readonly TechnicianOut[] }>) {
  const t = useTranslations("WorkOrders");
  const installation = [workOrder.installation_name, workOrder.installation_city].filter(Boolean).join(" · ");
  return (
    <li>
      <Link
        href={`/manager/work-orders/${workOrder.id}`}
        className="touch-target block rounded-lg border border-line bg-surface-raised p-4 hover:border-border-control"
      >
        <WorkOrderNumber id={workOrder.id} />
        <span className="block font-semibold break-words">{workOrder.customer_name}</span>
        <span className="block text-body-sm text-ink-muted break-words">{installation}</span>
        <span className="block text-body-sm text-ink-muted break-words">
          <TechnicianText id={workOrder.assigned_technician_id} technicians={technicians} />
        </span>
        <span className="mt-2 block">
          <StatusBadge tone={statusTone(workOrder.status)}>{t(`status.${workOrder.status}`)}</StatusBadge>
          {workOrder.scheduled_date && (
            <>
              {" "}
              <span className="text-body-sm font-medium tabular-nums text-ink-muted">
                {formatDate(workOrder.scheduled_date)}
              </span>
            </>
          )}
        </span>
      </Link>
    </li>
  );
}

// Listado de todas las OT de la empresa (gerente y admin). El orden es el de la API.
export function ManagerWorkOrdersView({ data, technicians, status, page }: Readonly<Props>) {
  const t = useTranslations("WorkOrders.manager");
  const common = useTranslations("Common");
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 md:px-8">
      <PageHeader
        title={t("title")}
        backHref="/manager"
        backLabel={common("backToPanel")}
        action={<ButtonLink href="/manager/work-orders/new">{t("newWorkOrder")}</ButtonLink>}
      />
      <WorkOrderStatusFilter active={status} />
      {data.items.length === 0 ? (
        <p className="mt-6 text-ink-muted">{t("empty")}</p>
      ) : (
        <ul className="mt-6 space-y-3">
          {data.items.map((workOrder) => (
            <WorkOrderRow key={workOrder.id} workOrder={workOrder} technicians={technicians} />
          ))}
        </ul>
      )}
      <Pagination
        basePath="/manager/work-orders"
        page={page}
        pageCount={pageCount(data.total)}
        query={status === null ? undefined : { status }}
      />
    </main>
  );
}
