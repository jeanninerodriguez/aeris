import { useLocale, useTranslations } from "next-intl";
import type { ChecklistOut, SignatureOut } from "@aeris/api-client/model";
import { ChecklistReadOnly } from "@/components/technician/ChecklistReadOnly";
import { formatSignedAt, shortHash } from "@/lib/signature";

type Props = { checklist: ChecklistOut | null; signature: SignatureOut | null; technicianName: string };

// Resumen de solo lectura del parte para el gerente: checklist, mediciones y conformidad del
// cliente (sin la imagen de la firma). Fotos: pendiente de S6; hasta entonces no se muestra nada.
export function ReportSummary({ checklist, signature, technicianName }: Readonly<Props>) {
  const t = useTranslations("ReportSummary");
  const s = useTranslations("Signature");
  const locale = useLocale();

  const items = signature
    ? [
        { label: s("signer"), value: signature.signer_name },
        { label: s("signerRole"), value: signature.signer_role },
        { label: s("signedAt"), value: formatSignedAt(signature.signed_at, locale) },
        { label: s("technician"), value: technicianName },
        { label: s("fingerprint"), value: shortHash(signature.snapshot_sha256) },
      ]
    : [];

  return (
    <section className="mt-6 space-y-6" aria-labelledby="report-summary-title">
      <h2 id="report-summary-title" className="font-heading text-lg font-semibold">
        {t("title")}
      </h2>
      {checklist ? <ChecklistReadOnly checklist={checklist} hint="" /> : <p>{t("noChecklist")}</p>}
      <div>
        <h3 className="font-heading text-base font-semibold">{s("title")}</h3>
        {signature ? (
          <dl className="mt-2 space-y-2">
            {items.map((item) => (
              <div key={item.label}>
                <dt className="text-body-sm font-semibold">{item.label}</dt>
                <dd className="break-words">{item.value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="mt-2">{t("noSignature")}</p>
        )}
      </div>
    </section>
  );
}
