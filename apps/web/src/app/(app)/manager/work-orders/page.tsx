import { redirect } from "next/navigation";
import { ManagerWorkOrdersView } from "@/components/manager/ManagerWorkOrdersView";
import { getTechnicians, getWorkOrderRows, getWorkOrderTotals } from "@/lib/api-server";
import { dedupeById } from "@/lib/manager-dashboard";
import { pageSegments, parseStatusFilter, parseFilter, filterCount, filterForStatus, filterStatuses } from "@/lib/manager-work-orders";
import { listUrl, readListFilters, toApiFilters } from "@/lib/manager-work-orders-search";
import { clampPage, offsetFor, parsePage } from "@/lib/pagination";

export const dynamic = "force-dynamic";

type Params = {
  estado?: string | string[];
  status?: string | string[];
  page?: string | string[];
  buscar?: string | string[];
  tecnico?: string | string[];
};

export default async function ManagerWorkOrdersPage({
  searchParams,
}: Readonly<{ searchParams: Promise<Params> }>) {
  const params = await searchParams;
  const requested = parsePage(params.page);
  const filters = readListFilters(params);

  // Enlaces guardados con el formato antiguo (?status=).
  const legacy = params.estado === undefined ? parseStatusFilter(params.status) : null;
  if (legacy !== null) redirect(listUrl(filterForStatus(legacy), filters, requested));

  const filter = parseFilter(params.estado);
  const apiFilters = toApiFilters(filters);
  const [totals, technicians] = await Promise.all([getWorkOrderTotals(apiFilters), getTechnicians()]);

  // Una página pasada de la última lleva a la última, conservando los filtros.
  const page = clampPage(requested, filterCount(filter, totals));
  if (page !== requested) redirect(listUrl(filter, filters, page));

  // Una OT puede cambiar de estado entre peticiones y llegar en dos tramos: se pinta una vez.
  const segments = pageSegments(filterStatuses(filter), totals, offsetFor(page));
  const items = dedupeById(await getWorkOrderRows(segments, apiFilters));

  return (
    <ManagerWorkOrdersView
      items={items}
      totals={totals}
      technicians={technicians}
      filter={filter}
      filters={filters}
      page={page}
    />
  );
}
