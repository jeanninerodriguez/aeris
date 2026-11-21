import { useTranslations } from "next-intl";
import { StatusIcon, type StatusIconKind } from "@/components/manager/report/StatusIcon";

export type HealthTone = "ok" | "aviso" | "alerta" | "neutro";

// Clases completas (Tailwind no ve nombres montados a trozos).
const TONE_CLASS: Record<HealthTone, string> = {
  ok: "border-estado-ok bg-estado-ok-fondo text-estado-ok",
  aviso: "border-estado-aviso bg-estado-aviso-fondo text-estado-aviso",
  alerta: "border-estado-alerta bg-estado-alerta-fondo text-estado-alerta",
  neutro: "border-estado-neutro bg-estado-neutro-fondo text-estado-neutro",
};
const TONE_ICON: Record<HealthTone, StatusIconKind> = { ok: "ok", aviso: "warning", alerta: "alert", neutro: "none" };

export type HealthCard = { name: string; label: string; value: string; tone: HealthTone };

// Franja de 4 tarjetas con el estado del parte. Estado = icono + texto + color.
export function HealthStrip({ cards }: Readonly<{ cards: readonly HealthCard[] }>) {
  const t = useTranslations("ReportSummary");
  return (
    <div role="group" aria-label={t("healthLabel")} data-testid="health-strip" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cards.map((card) => (
        <div
          key={card.name}
          data-card={card.name}
          className={`min-w-0 rounded-lg border p-3 ${TONE_CLASS[card.tone]}`}
        >
          <div className="flex items-center gap-2">
            <StatusIcon kind={TONE_ICON[card.tone]} />
            <span className="text-body-sm font-semibold">{card.label}</span>
          </div>
          <p className="mt-2 break-words text-2xl font-bold">{card.value}</p>
        </div>
      ))}
    </div>
  );
}
