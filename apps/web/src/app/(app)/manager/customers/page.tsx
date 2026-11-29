import { redirect } from "next/navigation";
import { CustomersView } from "@/components/manager/CustomersView";
import { getCustomerPage } from "@/lib/api-server";
import { customerListUrl, readCustomerFilters, toCustomerApiFilters } from "@/lib/manager-customers-search";
import { clampPage, parsePage } from "@/lib/pagination";

export const dynamic = "force-dynamic";

type Params = { page?: string | string[]; buscar?: string | string[]; tipo?: string | string[] };

export default async function CustomersPage({
  searchParams,
}: Readonly<{ searchParams: Promise<Params> }>) {
  const params = await searchParams;
  const requested = parsePage(params.page);
  const filters = readCustomerFilters(params);
  const data = await getCustomerPage(requested, toCustomerApiFilters(filters));

  // Una página pasada de la última lleva a la última, conservando los filtros.
  const page = clampPage(requested, data.total);
  if (page !== requested) redirect(customerListUrl(filters, page));

  return <CustomersView items={data.items} total={data.total} filters={filters} page={page} />;
}
