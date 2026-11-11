import { getTranslations } from "next-intl/server";
import { ButtonLink } from "@/components/Button";
import { DetailList } from "@/components/manager/DetailList";
import { ItemCard } from "@/components/manager/ItemCard";
import { PageHeader } from "@/components/manager/PageHeader";
import { CHILD_LIMIT, getEquipmentOfInstallation, getInstallation } from "@/lib/api-server";

export const dynamic = "force-dynamic";

export default async function InstallationPage({ params }: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  const [installation, equipment] = await Promise.all([
    getInstallation(id),
    getEquipmentOfInstallation(id),
  ]);
  const t = await getTranslations("Installations");
  const e = await getTranslations("Equipment");
  const common = await getTranslations("Common");

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 md:px-8">
      <PageHeader
        title={installation.name}
        backHref={`/manager/customers/${installation.customer_id}`}
        backLabel={common("backToCustomer")}
      />
      <DetailList
        items={[
          { label: t("fields.address_line"), value: installation.address_line },
          { label: t("fields.postal_code"), value: installation.postal_code },
          { label: t("fields.city"), value: installation.city },
          { label: t("fields.province"), value: installation.province },
          { label: t("fields.building_use"), value: t(`buildingUse.${installation.building_use}`) },
          { label: t("fields.contact_name"), value: installation.contact_name },
          { label: t("fields.contact_phone"), value: installation.contact_phone },
          { label: t("fields.access_notes"), value: installation.access_notes },
          { label: t("fields.contract_text"), value: installation.contract_text },
        ]}
      />

      <section aria-labelledby="equipment-title" className="mt-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="equipment-title" className="font-heading text-xl font-semibold">
            {e("title")}
          </h2>
          <ButtonLink href={`/manager/installations/${installation.id}/equipment/new`}>{e("new")}</ButtonLink>
        </div>
        {equipment.items.length === 0 ? (
          <p className="mt-4 text-ink-muted">{e("empty")}</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {equipment.items.map((item) => (
              <ItemCard
                key={item.id}
                title={e(`typology.${item.typology}`)}
                lines={[
                  [item.brand, item.model].filter(Boolean).join(" "),
                  item.serial_number ? `${e("fields.serial_number")}: ${item.serial_number}` : null,
                  item.location,
                  e("periodicity", { months: item.periodicity_months }),
                ]}
              />
            ))}
          </ul>
        )}
        {equipment.total > equipment.items.length && (
          <p className="mt-3 text-body-sm text-ink-muted">{common("showingFirst", { count: CHILD_LIMIT })}</p>
        )}
      </section>
    </main>
  );
}
