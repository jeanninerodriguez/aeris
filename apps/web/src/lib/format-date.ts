// Fecha sin hora (YYYY-MM-DD) para mostrar. Se formatea en UTC para que la zona horaria del
// dispositivo no la mueva un día. Inglés con formato británico.
const INTL_LOCALE = { es: "es-ES", en: "en-GB" } as const;

export function formatPlainDate(value: string, locale: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  const tag = INTL_LOCALE[locale as keyof typeof INTL_LOCALE] ?? "es-ES";
  return new Intl.DateTimeFormat(tag, { dateStyle: "long", timeZone: "UTC" }).format(date);
}
