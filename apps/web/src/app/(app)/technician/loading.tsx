import { useTranslations } from "next-intl";

export default function TechnicianLoading() {
  const t = useTranslations("Technician");
  return (
    <p role="status" className="text-ink-muted">
      {t("loading")}
    </p>
  );
}
