import { useTranslations } from "next-intl";
import type { ChecklistOut, SignatureOut } from "@aeris/api-client/model";
import { AcceptanceCard } from "@/components/manager/report/AcceptanceCard";
import { ChecklistGrid } from "@/components/manager/report/ChecklistGrid";
import { HealthStrip, type HealthCard, type HealthTone } from "@/components/manager/report/HealthStrip";
import { IncidentsBlock } from "@/components/manager/report/IncidentsBlock";
import { MeasurementCards } from "@/components/manager/report/MeasurementCards";
import { checklistCounts, incidentItems, measurementsCount } from "@/lib/report-summary";

type Props = { checklist: ChecklistOut | null; signature: SignatureOut | null; technicianName: string };

const EM_DASH = "—";

// Resumen de solo lectura del parte para el gerente: primero el estado (franja de 4 tarjetas) y las
// incidencias; debajo mediciones, checklist plegable y conformidad (sin la imagen de la firma).
// Fotos: pendiente de S6; hasta entonces no se muestra nada.
export function ReportSummary({ checklist, signature, technicianName }: Readonly<Props>) {
  const t = useTranslations("ReportSummary");
  const s = useTranslations("Signature");

  const counts = checklist ? checklistCounts(checklist.items) : null;
  const measured = checklist ? measurementsCount(checklist) : 0;
  const checklistTone: HealthTone = !counts || counts.total === 0 ? "neutro" : counts.ok === counts.total ? "ok" : "aviso";
  const cards: HealthCard[] = [
    {
      name: "checklist",
      label: t("cardChecklist"),
      value: counts ? t("checklistCount", { ok: counts.ok, total: counts.total }) : EM_DASH,
      tone: checklistTone,
    },
    {
      name: "incidents",
      label: t("cardIncidents"),
      value: counts ? String(counts.incidents) : EM_DASH,
      tone: !counts ? "neutro" : counts.incidents > 0 ? "alerta" : "ok",
    },
    {
      name: "measurements",
      label: t("cardMeasurements"),
      value: checklist ? t("measurementsCount", { count: measured }) : EM_DASH,
      tone: !checklist ? "neutro" : measured === 3 ? "ok" : "aviso",
    },
    {
      name: "acceptance",
      label: t("cardAcceptance"),
      value: signature ? t("acceptanceSigned") : t("acceptanceMissing"),
      tone: signature ? "ok" : "aviso",
    },
  ];

  return (
    <section className="mt-6 space-y-6" aria-labelledby="report-summary-title">
      <h2 id="report-summary-title" className="font-heading text-lg font-semibold">
        {t("title")}
      </h2>
      <HealthStrip cards={cards} />
      {checklist ? (
        <>
          <IncidentsBlock incidents={incidentItems(checklist.items)} />
          <MeasurementCards checklist={checklist} />
          <ChecklistGrid items={checklist.items} />
        </>
      ) : (
        <p>{t("noChecklist")}</p>
      )}
      <div>
        <h3 className="font-heading text-base font-semibold">{s("title")}</h3>
        {signature ? (
          <AcceptanceCard signature={signature} technicianName={technicianName} />
        ) : (
          <p className="mt-2">{t("noSignature")}</p>
        )}
      </div>
    </section>
  );
}
