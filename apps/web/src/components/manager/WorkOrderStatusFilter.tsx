import Link from "next/link";
import { useTranslations } from "next-intl";
import { WORK_ORDER_STATUSES, type WorkOrderStatusFilter as Status } from "@/lib/manager-work-orders";

const BASE = "/manager/work-orders";
const LINK_CLASS =
  "touch-target inline-flex items-center rounded-pill border px-4 text-body-sm font-semibold";
const ACTIVE_CLASS = `${LINK_CLASS} border-action bg-action text-on-action`;
const IDLE_CLASS = `${LINK_CLASS} border-border-control text-ink`;

// Filtro por estado: enlaces (sin JavaScript). Cambiar de filtro vuelve a la página 1.
export function WorkOrderStatusFilter({ active }: Readonly<{ active: Status | null }>) {
  const t = useTranslations("WorkOrders");
  return (
    <nav aria-label={t("manager.filterLabel")} className="mt-4">
      <ul className="flex flex-wrap gap-2">
        <li>
          <Link
            href={BASE}
            aria-current={active === null ? "page" : undefined}
            className={active === null ? ACTIVE_CLASS : IDLE_CLASS}
          >
            {t("manager.filterAll")}
          </Link>
        </li>
        {WORK_ORDER_STATUSES.map((status) => (
          <li key={status}>
            <Link
              href={`${BASE}?status=${status}`}
              aria-current={active === status ? "page" : undefined}
              className={active === status ? ACTIVE_CLASS : IDLE_CLASS}
            >
              {t(`status.${status}`)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
