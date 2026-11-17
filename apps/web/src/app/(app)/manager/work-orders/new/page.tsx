import { NewWorkOrderView } from "@/components/manager/NewWorkOrderView";
import {
  findCustomer,
  findEquipmentOfInstallation,
  findInstallationsOfCustomer,
  getCustomersForNewWorkOrder,
} from "@/lib/api-server";
import { resolveCascade } from "@/lib/new-work-order-cascade";

export const dynamic = "force-dynamic";

export default async function NewWorkOrderPage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ customer?: string | string[]; installation?: string | string[] }> }>) {
  const params = await searchParams;
  const cascade = await resolveCascade(params, {
    loadCustomer: findCustomer,
    loadInstallations: findInstallationsOfCustomer,
    loadEquipment: findEquipmentOfInstallation,
  });
  // La lista de clientes solo hace falta en el primer paso.
  const customers = cascade.customer ? { items: [], truncated: false } : await getCustomersForNewWorkOrder();

  return (
    <NewWorkOrderView
      customers={customers.items}
      customersTruncated={customers.truncated}
      customer={cascade.customer}
      installations={cascade.installations}
      installation={cascade.installation}
      equipment={cascade.equipment}
    />
  );
}
