import { useTranslations } from "next-intl";
import { workOrderNumber } from "@/lib/work-order-number";

// «OT 391E5EC9»: la referencia de la OT en tarjetas y detalles, en Inter y con cifras tabulares.
export function WorkOrderNumber({ id }: Readonly<{ id: string }>) {
  const t = useTranslations("WorkOrders");
  return <span className="block text-body-sm tabular-nums text-ink-muted">{t("number", { number: workOrderNumber(id) })}</span>;
}
