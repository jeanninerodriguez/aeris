import Link from "next/link";
import { useTranslations } from "next-intl";
import type { CustomerOut, EquipmentOut, InstallationOut } from "@aeris/api-client/model";
import { Button } from "@/components/Button";
import { FormField } from "@/components/forms/FormField";
import { FIELD_CLASS } from "@/components/forms/styles";
import { WorkOrderForm } from "@/components/forms/WorkOrderForm";
import { DetailList } from "@/components/manager/DetailList";
import { PageHeader } from "@/components/manager/PageHeader";

const NEW_PATH = "/manager/work-orders/new";

type Props = {
  customers: readonly CustomerOut[];
  customersTruncated: boolean;
  customer: CustomerOut | null;
  installations: readonly InstallationOut[];
  installation: InstallationOut | null;
  equipment: readonly EquipmentOut[];
};

// Alta de OT en tres pasos guiados por la URL (GET, sin JavaScript): cliente → instalación →
// formulario con los equipos de esa instalación. Crear no asigna: la OT nace pendiente.
export function NewWorkOrderView({
  customers,
  customersTruncated,
  customer,
  installations,
  installation,
  equipment,
}: Readonly<Props>) {
  const t = useTranslations("WorkOrders.create");
  const f = useTranslations("Forms");
  const common = useTranslations("Common");

  return (
    <main className="mx-auto max-w-xl px-4 py-8 md:px-8">
      <PageHeader title={t("title")} backHref="/manager/work-orders" backLabel={common("backToWorkOrders")} />

      {customer === null &&
        (customers.length === 0 ? (
          <p className="mt-6 text-ink-muted">{t("noCustomers")}</p>
        ) : (
          <form method="get" action={NEW_PATH} className="mt-6 space-y-4">
            <FormField id="customer" label={t("customerStep")}>
              {(p) => (
                <select {...p} name="customer" defaultValue="" className={FIELD_CLASS}>
                  <option value="">{f("choose")}</option>
                  {customers.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              )}
            </FormField>
            {customersTruncated && <p className="text-body-sm text-ink-muted">{t("truncated")}</p>}
            <Button type="submit">{t("continue")}</Button>
          </form>
        ))}

      {customer !== null && (
        <>
          <DetailList items={[{ label: t("customerStep"), value: customer.name }]} />
          <p className="mt-2">
            <Link href={NEW_PATH} className="touch-target inline-flex items-center text-link underline">
              {t("changeCustomer")}
            </Link>
          </p>
        </>
      )}

      {customer !== null && installation === null &&
        (installations.length === 0 ? (
          <p className="mt-6 text-ink-muted">{t("noInstallations")}</p>
        ) : (
          <form method="get" action={NEW_PATH} className="mt-6 space-y-4">
            <input type="hidden" name="customer" value={customer.id} />
            <FormField id="installation" label={t("installationStep")}>
              {(p) => (
                <select {...p} name="installation" defaultValue="" className={FIELD_CLASS}>
                  <option value="">{f("choose")}</option>
                  {installations.map((item) => (
                    <option key={item.id} value={item.id}>
                      {[item.name, item.city].filter(Boolean).join(" · ")}
                    </option>
                  ))}
                </select>
              )}
            </FormField>
            <Button type="submit">{t("continue")}</Button>
          </form>
        ))}

      {customer !== null && installation !== null && (
        <>
          <DetailList items={[{ label: t("installationStep"), value: installation.name }]} />
          <p className="mt-2">
            <Link
              href={`${NEW_PATH}?customer=${customer.id}`}
              className="touch-target inline-flex items-center text-link underline"
            >
              {t("changeInstallation")}
            </Link>
          </p>
          {equipment.length === 0 ? (
            <p className="mt-6 text-ink-muted">{t("noEquipment")}</p>
          ) : (
            <WorkOrderForm installationId={installation.id} equipment={equipment} />
          )}
        </>
      )}
    </main>
  );
}
