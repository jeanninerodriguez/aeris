import { useTranslations } from "next-intl";
import type { SignatureOut } from "@aeris/api-client/model";
import { formatDateTime } from "@/lib/format-date";
import { shortHash } from "@/lib/signature";

// Conformidad del cliente: quién, cuándo, técnico y huella abreviada. Sin la imagen de la firma.
export function AcceptanceCard({ signature, technicianName }: Readonly<{ signature: SignatureOut; technicianName: string }>) {
  const s = useTranslations("Signature");
  const rows = [
    { label: s("signer"), value: signature.signer_name, className: "break-words" },
    { label: s("signerRole"), value: signature.signer_role, className: "break-words" },
    { label: s("signedAt"), value: formatDateTime(signature.signed_at), className: "break-words tabular-nums" },
    { label: s("technician"), value: technicianName, className: "break-words" },
    { label: s("fingerprint"), value: shortHash(signature.snapshot_sha256), className: "break-all font-mono text-body-sm tabular-nums" },
  ];
  return (
    <dl data-testid="acceptance-card" className="mt-2 grid grid-cols-1 gap-3 rounded-lg border border-line bg-surface-raised p-3 sm:grid-cols-2">
      {rows.map((row) => (
        <div key={row.label} className="min-w-0">
          <dt className="text-body-sm text-ink-muted">{row.label}</dt>
          <dd className={row.className}>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}
