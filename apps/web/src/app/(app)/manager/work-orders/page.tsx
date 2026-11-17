import { redirect } from "next/navigation";
import { ManagerWorkOrdersView } from "@/components/manager/ManagerWorkOrdersView";
import { getTechnicians, getWorkOrderPage } from "@/lib/api-server";
import { parseStatusFilter } from "@/lib/manager-work-orders";
import { clampPage, parsePage } from "@/lib/pagination";

export const dynamic = "force-dynamic";

export default async function ManagerWorkOrdersPage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ page?: string | string[]; status?: string | string[] }> }>) {
  const params = await searchParams;
  const requested = parsePage(params.page);
  const status = parseStatusFilter(params.status);
  const [data, technicians] = await Promise.all([getWorkOrderPage(requested, status), getTechnicians()]);

  // Una página pasada de la última lleva a la última, conservando el filtro.
  const page = clampPage(requested, data.total);
  if (page !== requested) {
    const query = new URLSearchParams(status === null ? {} : { status });
    query.set("page", String(page));
    redirect(`/manager/work-orders?${query}`);
  }

  return <ManagerWorkOrdersView data={data} technicians={technicians} status={status} page={page} />;
}
