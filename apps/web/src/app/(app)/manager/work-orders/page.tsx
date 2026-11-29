import { redirect } from "next/navigation";
import { ManagerWorkOrdersView } from "@/components/manager/ManagerWorkOrdersView";
import { getWorkOrderRows, getWorkOrderTotals } from "@/lib/api-server";
import { dedupeById } from "@/lib/manager-dashboard";
import { pageSegments, parseStatusFilter, parseFilter, filterCount, filterForStatus, filterStatuses } from "@/lib/manager-work-orders";
import { clampPage, offsetFor, parsePage } from "@/lib/pagination";

export const dynamic = "force-dynamic";

type Params = { estado?: string | string[]; status?: string | string[]; page?: string | string[] };

function listUrl(estado: string, page: number): string {
  const query = new URLSearchParams({ estado });
  if (page > 1) query.set("page", String(page));
  return `/manager/work-orders?${query}`;
}

export default async function ManagerWorkOrdersPage({
  searchParams,
}: Readonly<{ searchParams: Promise<Params> }>) {
  const params = await searchParams;
  const requested = parsePage(params.page);

  // Enlaces guardados con el formato antiguo (?status=).
  const legacy = params.estado === undefined ? parseStatusFilter(params.status) : null;
  if (legacy !== null) redirect(listUrl(filterForStatus(legacy), requested));

  const filter = parseFilter(params.estado);
  const totals = await getWorkOrderTotals();

  // Una página pasada de la última lleva a la última, conservando el filtro.
  const page = clampPage(requested, filterCount(filter, totals));
  if (page !== requested) redirect(listUrl(filter, page));

  // Una OT puede cambiar de estado entre peticiones y llegar en dos tramos: se pinta una vez.
  const items = dedupeById(await getWorkOrderRows(pageSegments(filterStatuses(filter), totals, offsetFor(page))));

  return <ManagerWorkOrdersView items={items} totals={totals} filter={filter} page={page} />;
}
