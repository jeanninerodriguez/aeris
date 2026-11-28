import { useTranslations } from "next-intl";
import { WarningIcon } from "@/components/icons";

// Aviso de un bloque que no se calcula porque no se han podido cargar todas las OT.
export function TooManyNotice() {
  const t = useTranslations("Manager.dashboard");
  return (
    <p data-notice className="flex items-center gap-2 rounded-md bg-estado-aviso-fondo p-3 text-body-sm font-semibold text-estado-aviso">
      <WarningIcon />
      <span>{t("tooMany")}</span>
    </p>
  );
}
