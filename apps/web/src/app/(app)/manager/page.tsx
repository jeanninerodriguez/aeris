import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireArea } from "@/lib/session";

export default async function ManagerHome() {
  const session = await requireArea("manager");
  const t = await getTranslations("Manager");

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 md:px-8">
      <h1 className="font-heading text-3xl font-bold md:text-4xl">{t("title")}</h1>
      <p className="mt-2 text-body-sm text-ink-muted">{t("intro", { name: session.user.name })}</p>
      <ul className="mt-6 space-y-3">
        <li>
          <Link
            href="/manager/work-orders"
            className="touch-target block rounded-lg border border-line bg-surface-raised p-4 hover:border-border-control"
          >
            <span className="block font-semibold">{t("workOrders.title")}</span>
            <span className="block text-body-sm text-ink-muted">{t("workOrders.description")}</span>
          </Link>
        </li>
        <li>
          <Link
            href="/manager/customers"
            className="touch-target block rounded-lg border border-line bg-surface-raised p-4 hover:border-border-control"
          >
            <span className="block font-semibold">{t("customers.title")}</span>
            <span className="block text-body-sm text-ink-muted">{t("customers.description")}</span>
          </Link>
        </li>
      </ul>
    </main>
  );
}
