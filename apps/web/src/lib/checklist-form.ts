// Ayudas de presentación del checklist (puras).

// Número de la API → texto del campo, con coma decimal (la web está pensada para es; validateChecklist
// acepta coma y punto).
export function formatMeasurement(value: number | null | undefined): string {
  return value == null ? "" : String(value).replace(".", ",");
}

export function checklistLabel(label: { es: string; en: string }, locale: string): string {
  return locale === "en" ? label.en : label.es;
}
