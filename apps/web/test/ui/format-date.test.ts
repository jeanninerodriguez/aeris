import { describe, expect, test } from "vitest";
import { formatDate, formatDateTime } from "@/lib/format-date";

// A5: formateador único. dd/mm/aaaa y dd/mm/aaaa · HH:MM (24 h, Europe/Madrid), igual en español y en
// inglés británico: el idioma ya no cambia la fecha.

describe("formatDate (fecha sin hora)", () => {
  test("dd/mm/aaaa con ceros", () => {
    expect(formatDate("2026-07-14")).toBe("14/07/2026");
    expect(formatDate("2026-01-05")).toBe("05/01/2026");
  });

  test("no se mueve de día por la zona del dispositivo", () => {
    expect(formatDate("2026-12-31")).toBe("31/12/2026");
    expect(formatDate("2027-01-01")).toBe("01/01/2027");
  });

  test("un valor que no es fecha se devuelve tal cual", () => {
    expect(formatDate("")).toBe("");
    expect(formatDate("14/07/2026")).toBe("14/07/2026");
    expect(formatDate("2026-02-31")).toBe("2026-02-31");
  });
});

describe("formatDateTime (instante UTC → Europe/Madrid)", () => {
  test("verano (UTC+2): 08:30 UTC son las 10:30", () => {
    expect(formatDateTime("2026-07-14T08:30:00Z")).toBe("14/07/2026 · 10:30");
  });

  test("invierno (UTC+1): 08:30 UTC son las 09:30", () => {
    expect(formatDateTime("2026-01-14T08:30:00Z")).toBe("14/01/2026 · 09:30");
  });

  test("cerca de medianoche cambia de día en Madrid y la hora va en 24 h con 00", () => {
    expect(formatDateTime("2026-07-14T22:30:00Z")).toBe("15/07/2026 · 00:30");
  });

  test("cambio de hora de octubre: 00:30 UTC del 25/10/2026 aún es CEST (02:30)", () => {
    expect(formatDateTime("2026-10-25T00:30:00Z")).toBe("25/10/2026 · 02:30");
  });

  test("un valor que no es fecha se devuelve tal cual", () => {
    expect(formatDateTime("no es una fecha")).toBe("no es una fecha");
  });
});
