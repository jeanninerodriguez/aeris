// Número de OT que ve el usuario: 391E5EC9. Puro: sin Next ni DOM.
// Debe coincidir con report_number() de apps/api/src/aeris/reports/model.py. Provisional hasta que la API devuelva el número.
export function workOrderNumber(id: string): string {
  return id.replaceAll("-", "").slice(0, 8).toUpperCase();
}
