import { describe, expect, test } from "vitest";
import {
  canStartWorkOrder,
  groupMyWorkOrders,
  madridDate,
  pageSlice,
  shortDateLabel,
} from "@/lib/my-work-orders";
import { OTHER_USER_ID, USER_ID, makeItem } from "./helpers/fixtures";

// 14/07/2026 10:00 UTC = 12:00 CEST en Madrid: «hoy» es el 14 de julio (2026-07-14)
const NOW = new Date("2026-07-14T10:00:00Z");

function keys(result: ReturnType<typeof groupMyWorkOrders>) {
  return result.groups.map((g) => g.key);
}
function ids(result: ReturnType<typeof groupMyWorkOrders>, key: string) {
  return result.groups.find((g) => g.key === key)?.items.map((i) => i.id);
}

describe("agrupación y orden", () => {
  test("Hoy, Atrasadas, Próximas y Sin fecha, en ese orden (D195)", () => {
    const items = [
      makeItem({ id: "undated", scheduled_date: null }),
      makeItem({ id: "future", scheduled_date: "2026-07-20" }),
      makeItem({ id: "today", scheduled_date: "2026-07-14" }),
      makeItem({ id: "late", scheduled_date: "2026-07-01" }),
    ];
    const result = groupMyWorkOrders(items, USER_ID, NOW);
    expect(keys(result)).toEqual(["today", "overdue", "upcoming", "undated"]);
    expect(ids(result, "overdue")).toEqual(["late"]);
    expect(ids(result, "today")).toEqual(["today"]);
    expect(ids(result, "upcoming")).toEqual(["future"]);
    expect(ids(result, "undated")).toEqual(["undated"]);
  });

  test("Atrasadas no aparece si está vacío", () => {
    const items = [makeItem({ id: "a", scheduled_date: "2026-07-14" })];
    const result = groupMyWorkOrders(items, USER_ID, NOW);
    expect(keys(result)).not.toContain("overdue");
    expect(keys(result)).toEqual(["today"]);
  });

  test("sin OT no hay grupos", () => {
    const result = groupMyWorkOrders([], USER_ID, NOW);
    expect(result.groups).toEqual([]);
    expect(result.pendingApproval).toEqual([]);
  });

  test("En ejecución antes que Asignada en cada grupo", () => {
    const items = [
      makeItem({ id: "a1", status: "assigned", scheduled_date: "2026-07-14" }),
      makeItem({ id: "p1", status: "in_progress", scheduled_date: "2026-07-14" }),
      makeItem({ id: "a2", status: "assigned", scheduled_date: "2026-07-01" }),
      makeItem({ id: "p2", status: "in_progress", scheduled_date: "2026-07-01" }),
      makeItem({ id: "a3", status: "assigned", scheduled_date: null }),
      makeItem({ id: "p3", status: "in_progress", scheduled_date: null }),
    ];
    const result = groupMyWorkOrders(items, USER_ID, NOW);
    expect(ids(result, "today")).toEqual(["p1", "a1"]);
    expect(ids(result, "overdue")).toEqual(["p2", "a2"]);
    expect(ids(result, "undated")).toEqual(["p3", "a3"]);
  });

  test("conserva el orden recibido de la API (estable) entre iguales", () => {
    const items = ["c", "a", "d", "b"].map((id) =>
      makeItem({ id, status: "assigned", scheduled_date: "2026-07-20" }),
    );
    const mixed = [
      ...items.slice(0, 2),
      makeItem({ id: "x", status: "in_progress", scheduled_date: "2026-07-20" }),
      ...items.slice(2),
    ];
    const result = groupMyWorkOrders(mixed, USER_ID, NOW);
    expect(ids(result, "upcoming")).toEqual(["x", "c", "a", "d", "b"]);
  });

  test("Pendiente de aprobación va aparte, fuera de los grupos, en el orden recibido", () => {
    const items = [
      makeItem({ id: "pa1", status: "pending_approval", scheduled_date: "2026-07-01" }),
      makeItem({ id: "a", status: "assigned", scheduled_date: "2026-07-14" }),
      makeItem({ id: "pa2", status: "pending_approval", scheduled_date: null }),
    ];
    const result = groupMyWorkOrders(items, USER_ID, NOW);
    expect(result.pendingApproval.map((i) => i.id)).toEqual(["pa1", "pa2"]);
    expect(result.groups.flatMap((g) => g.items.map((i) => i.id))).toEqual(["a"]);
  });

  test("pending, completed y cancelled no salen", () => {
    const items = (["pending", "completed", "cancelled"] as const).map((status) =>
      makeItem({ id: status, status }),
    );
    const result = groupMyWorkOrders(items, USER_ID, NOW);
    expect(result.groups).toEqual([]);
    expect(result.pendingApproval).toEqual([]);
  });

  test("solo las mías (también sin técnico asignado fuera)", () => {
    const items = [
      makeItem({ id: "mine", assigned_technician_id: USER_ID }),
      makeItem({ id: "other", assigned_technician_id: OTHER_USER_ID }),
      makeItem({ id: "nobody", assigned_technician_id: null }),
      makeItem({ id: "other-pa", status: "pending_approval", assigned_technician_id: OTHER_USER_ID }),
    ];
    const result = groupMyWorkOrders(items, USER_ID, NOW);
    expect(result.groups.flatMap((g) => g.items.map((i) => i.id))).toEqual(["mine"]);
    expect(result.pendingApproval).toEqual([]);
  });

  test("una fecha mal formada se trata como sin fecha", () => {
    const result = groupMyWorkOrders([makeItem({ id: "x", scheduled_date: "pronto" })], USER_ID, NOW);
    expect(keys(result)).toEqual(["undated"]);
  });
});

describe("«hoy» en Europe/Madrid (borde de medianoche)", () => {
  test("verano (UTC+2): 22:30 UTC ya es el día siguiente", () => {
    expect(madridDate(new Date("2026-07-14T22:30:00Z"))).toBe("2026-07-15");
    expect(madridDate(new Date("2026-07-14T21:59:59Z"))).toBe("2026-07-14");
    expect(madridDate(new Date("2026-07-14T23:30:00Z"))).toBe("2026-07-15");
  });

  test("invierno (UTC+1): 23:30 UTC ya es el día siguiente", () => {
    expect(madridDate(new Date("2026-11-13T23:30:00Z"))).toBe("2026-11-14");
    expect(madridDate(new Date("2026-11-13T22:59:59Z"))).toBe("2026-11-13");
  });

  test("cambios de hora: 29/03 (adelanto) y 25/10 (retraso)", () => {
    expect(madridDate(new Date("2026-03-28T23:30:00Z"))).toBe("2026-03-29");
    expect(madridDate(new Date("2026-10-25T22:30:00Z"))).toBe("2026-10-25");
    expect(madridDate(new Date("2026-10-25T23:00:00Z"))).toBe("2026-10-26");
  });

  test("una OT del 14 y otra del 15 caen donde toca a las 22:30 UTC de verano", () => {
    const items = [
      makeItem({ id: "d14", scheduled_date: "2026-07-14" }),
      makeItem({ id: "d15", scheduled_date: "2026-07-15" }),
      makeItem({ id: "d16", scheduled_date: "2026-07-16" }),
    ];
    const late = groupMyWorkOrders(items, USER_ID, new Date("2026-07-14T22:30:00Z"));
    expect(ids(late, "overdue")).toEqual(["d14"]);
    expect(ids(late, "today")).toEqual(["d15"]);
    expect(ids(late, "upcoming")).toEqual(["d16"]);

    const before = groupMyWorkOrders(items, USER_ID, new Date("2026-07-14T21:30:00Z"));
    expect(keys(before)).toEqual(["today", "upcoming"]);
    expect(ids(before, "today")).toEqual(["d14"]);
    expect(ids(before, "upcoming")).toEqual(["d15", "d16"]);
  });

  test("lo mismo a las 23:30 UTC de invierno", () => {
    const items = [
      makeItem({ id: "d13", scheduled_date: "2026-11-13" }),
      makeItem({ id: "d14", scheduled_date: "2026-11-14" }),
      makeItem({ id: "d15", scheduled_date: "2026-11-15" }),
    ];
    const result = groupMyWorkOrders(items, USER_ID, new Date("2026-11-13T23:30:00Z"));
    expect(ids(result, "overdue")).toEqual(["d13"]);
    expect(ids(result, "today")).toEqual(["d14"]);
    expect(ids(result, "upcoming")).toEqual(["d15"]);
  });
});

describe("canStartWorkOrder (estado × «es mía»)", () => {
  const statuses = [
    "pending",
    "assigned",
    "in_progress",
    "pending_approval",
    "completed",
    "cancelled",
  ] as const;

  for (const status of statuses) {
    test(`${status}: mía=${status === "assigned"}`, () => {
      expect(canStartWorkOrder({ status, assigned_technician_id: USER_ID }, USER_ID)).toBe(
        status === "assigned",
      );
    });
    test(`${status}: de otro nunca`, () => {
      expect(canStartWorkOrder({ status, assigned_technician_id: OTHER_USER_ID }, USER_ID)).toBe(false);
    });
  }

  test("sin técnico asignado no", () => {
    expect(canStartWorkOrder({ status: "assigned", assigned_technician_id: null }, USER_ID)).toBe(false);
  });
});

describe("pageSlice (paginación en memoria, 50 por página)", () => {
  const all = Array.from({ length: 120 }, (_, i) => i);
  test("páginas 1, 3 y fuera de rango", () => {
    expect(pageSlice(all, 1)).toHaveLength(50);
    expect(pageSlice(all, 1)[0]).toBe(0);
    expect(pageSlice(all, 3)).toEqual(all.slice(100));
    expect(pageSlice(all, 4)).toEqual([]);
  });
});

describe("groupMyWorkOrders devuelve today", () => {
  test("coincide con madridDate(now), sin segunda lógica de «hoy»", () => {
    expect(groupMyWorkOrders([], USER_ID, NOW).today).toBe(madridDate(NOW));
    expect(groupMyWorkOrders([], USER_ID, NOW).today).toBe("2026-07-14");
  });
});

describe("shortDateLabel", () => {
  const today = "2026-11-13";

  test("hoy, mañana y ayer", () => {
    expect(shortDateLabel("2026-11-13", today)).toEqual({ kind: "today" });
    expect(shortDateLabel("2026-11-14", today)).toEqual({ kind: "tomorrow" });
    expect(shortDateLabel("2026-11-12", today)).toEqual({ kind: "yesterday" });
  });

  test("otra fecha: dd/mm/aaaa", () => {
    expect(shortDateLabel("2026-11-20", today)).toEqual({ kind: "date", text: "20/11/2026" });
    expect(shortDateLabel("2026-01-05", today)).toEqual({ kind: "date", text: "05/01/2026" });
  });

  test("cambio de mes", () => {
    expect(shortDateLabel("2026-11-01", "2026-10-31")).toEqual({ kind: "tomorrow" });
    expect(shortDateLabel("2026-10-31", "2026-11-01")).toEqual({ kind: "yesterday" });
  });

  test("cambio de año", () => {
    expect(shortDateLabel("2027-01-01", "2026-12-31")).toEqual({ kind: "tomorrow" });
    expect(shortDateLabel("2026-12-31", "2027-01-01")).toEqual({ kind: "yesterday" });
  });

  test("nulo o inválido: sin etiqueta", () => {
    expect(shortDateLabel(null, today)).toBeNull();
    expect(shortDateLabel("", today)).toBeNull();
    expect(shortDateLabel("13/11/2026", today)).toBeNull();
    expect(shortDateLabel("2026-11-13T10:00:00Z", today)).toBeNull();
  });

  test("medianoche: 23:30Z de noviembre ya es el día siguiente en Madrid", () => {
    const todayMadrid = madridDate(new Date("2026-11-13T23:30:00Z"));
    expect(todayMadrid).toBe("2026-11-14");
    expect(shortDateLabel("2026-11-13", todayMadrid)).toEqual({ kind: "yesterday" });
    expect(shortDateLabel("2026-11-14", todayMadrid)).toEqual({ kind: "today" });
  });

  test("medianoche inversa: 22:30Z de noviembre sigue siendo el mismo día en Madrid", () => {
    const todayMadrid = madridDate(new Date("2026-11-13T22:30:00Z"));
    expect(todayMadrid).toBe("2026-11-13");
    expect(shortDateLabel("2026-11-13", todayMadrid)).toEqual({ kind: "today" });
    expect(shortDateLabel("2026-11-14", todayMadrid)).toEqual({ kind: "tomorrow" });
  });

  test("verano: 22:30Z de julio ya es el 15/07 en Madrid (CEST)", () => {
    const todayMadrid = madridDate(new Date("2026-07-14T22:30:00Z"));
    expect(todayMadrid).toBe("2026-07-15");
    expect(shortDateLabel("2026-07-14", todayMadrid)).toEqual({ kind: "yesterday" });
    expect(shortDateLabel("2026-07-15", todayMadrid)).toEqual({ kind: "today" });
    expect(shortDateLabel("2026-07-20", todayMadrid)).toEqual({ kind: "date", text: "20/07/2026" });
  });
});
