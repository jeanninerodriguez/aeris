// Formateador único de fechas (A5). Mismo formato en español e inglés, sin depender del idioma ni de
// la zona del dispositivo (Manual de marca: fechas 07/10/2026, horas en 24 h):
//   formatDate      «dd/mm/aaaa»          fecha sin hora (YYYY-MM-DD), sin mover de día
//   formatDateTime  «dd/mm/aaaa · HH:MM»  instante UTC mostrado en Europe/Madrid
// Un valor que no se puede interpretar se devuelve tal cual.
const MADRID = "Europe/Madrid";
const PLAIN_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const dateTimeFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: MADRID,
});

function plainParts(value: string): { year: string; month: string; day: string } | null {
  const match = PLAIN_DATE.exec(value);
  if (!match) return null;
  const [, year, month, day] = match as unknown as [string, string, string, string];
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.getUTCDate() !== Number(day)) return null;
  return { year, month, day };
}

export function formatDate(value: string): string {
  const parts = plainParts(value);
  return parts ? `${parts.day}/${parts.month}/${parts.year}` : value;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const p = Object.fromEntries(dateTimeFormat.formatToParts(date).map((part) => [part.type, part.value]));
  return `${p.day}/${p.month}/${p.year} · ${p.hour}:${p.minute}`;
}
