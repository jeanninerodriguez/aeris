import { useTranslations } from "next-intl";
import type { TechnicianOut } from "@aeris/api-client/model";
import { ButtonLink } from "@/components/Button";
import { PageHeader } from "@/components/manager/PageHeader";
import { formatDate } from "@/lib/format-date";
import type { Dashboard } from "@/lib/manager-dashboard";
import { AttentionList } from "./AttentionList";
import { PlanningBar } from "./PlanningBar";
import { SummaryCards } from "./SummaryCards";
import { TechnicianTable } from "./TechnicianTable";

type Props = {
  userName: string;
  tenantName: string | null;
  dashboard: Dashboard;
  technicians: readonly TechnicianOut[];
};

// Dashboard del gerente. Las cifras se pintan en dos sitios del DOM y solo se ve una copia
// (display:none en la otra): en escritorio van antes de «Requiere tu atención» y en móvil después.
// No se usa `order`, para que el teclado y el lector sigan el orden visible.
export function ManagerDashboard({ userName, tenantName, dashboard, technicians }: Readonly<Props>) {
  const t = useTranslations("Manager.dashboard");
  const date = formatDate(dashboard.today);
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 md:px-8">
      <PageHeader
        title={t("greeting", { name: userName })}
        subtitle={tenantName ? `${tenantName} · ${date}` : date}
        action={
          <ButtonLink href="/manager/work-orders/new" className="shrink-0 self-end whitespace-nowrap sm:self-auto">
            {t("newWorkOrder")}
          </ButtonLink>
        }
      />
      <SummaryCards figures={dashboard.figures} className="hidden md:grid md:grid-cols-4" />
      <AttentionList rows={dashboard.attention} truncated={dashboard.truncated} />
      <SummaryCards figures={dashboard.figures} className="grid grid-cols-2 md:hidden" />
      <PlanningBar counts={dashboard.planning} />
      <TechnicianTable rows={dashboard.technicians} hasActiveTechnicians={technicians.length > 0} />
    </main>
  );
}
