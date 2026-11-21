import { useTranslations } from "next-intl";

type DetailItem = { label: string; value: string | null | undefined; tabular?: boolean };

// Datos de una ficha. Lo que no se ha rellenado se muestra como «Sin indicar».
export function DetailList({ items }: Readonly<{ items: DetailItem[] }>) {
  const t = useTranslations("Common");
  return (
    <dl className="mt-4 grid gap-3 rounded-lg border border-line bg-surface-raised p-4 sm:grid-cols-2">
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="text-caption text-ink-muted">{item.label}</dt>
          <dd className={`text-body break-words whitespace-pre-line${item.tabular ? " tabular-nums" : ""}`}>{item.value || t("notProvided")}</dd>
        </div>
      ))}
    </dl>
  );
}
