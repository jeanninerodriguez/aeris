import { redirect } from "next/navigation";
import { MyWorkOrdersList } from "@/components/technician/MyWorkOrdersList";
import { getMyWorkOrders } from "@/lib/api-server";
import { groupMyWorkOrders, pageSlice } from "@/lib/my-work-orders";
import { clampPage, pageCount, parsePage } from "@/lib/pagination";
import { requireArea } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function MyWorkOrdersPage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ page?: string | string[] }> }>) {
  const session = await requireArea("technician");
  const requested = parsePage((await searchParams).page);
  const { items, truncated } = await getMyWorkOrders(session.user.id);
  const { groups, pendingApproval, today } = groupMyWorkOrders(items, session.user.id, new Date());

  // Una página pasada de la última lleva a la última.
  const page = clampPage(requested, pendingApproval.length);
  if (page !== requested) redirect(`/technician?page=${page}`);

  return (
    <MyWorkOrdersList
      groups={groups}
      today={today}
      pendingApproval={{
        items: pageSlice(pendingApproval, page),
        page,
        pageCount: pageCount(pendingApproval.length),
      }}
      truncated={truncated}
    />
  );
}
