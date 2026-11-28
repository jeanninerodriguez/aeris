import { describe, expect, test } from "vitest";
import type { TechnicianOut, WorkOrderListItem } from "@aeris/api-client/model";
import {
  attentionRows,
  buildDashboard,
  dashboardFigures,
  dedupeById,
  isOverdue,
  planningCounts,
  technicianRows,
  type DashboardData,
} from "@/lib/manager-dashboard";
import { makeItem } from "./helpers/fixtures";

const TODAY = "2026-07-15";
const NOW = new Date("2026-07-15T10:00:00Z");

const ANA: TechnicianOut = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", name: "Ana Técnica" };
const BEA: TechnicianOut = { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", name: "Bea Frío" };
const GONE_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const OTHER_GONE_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

type Status = WorkOrderListItem["status"];
const item = (id: string, status: Status, over: Partial<WorkOrderListItem> = {}) =>
  makeItem({ id, status, assigned_technician_id: ANA.id, ...over });

const data = (items: WorkOrderListItem[], over: Partial<DashboardData> = {}): DashboardData => ({
  items,
  totals: { pending: 0, assigned: 0, in_progress: 0, pending_approval: 0 },
  truncated: false,
  ...over,
});

describe("dashboardFigures", () => {
  test("abiertas = suma de los cuatro totales; el resto, el total de su estado", () => {
    expect(dashboardFigures({ pending: 4, assigned: 3, in_progress: 2, pending_approval: 1 })).toEqual({
      open: 10,
      inProgress: 2,
      pendingApproval: 1,
      unassigned: 4,
    });
  });

  test("sin OT, todo cero", () => {
    expect(dashboardFigures({ pending: 0, assigned: 0, in_progress: 0, pending_approval: 0 })).toEqual({
      open: 0,
      inProgress: 0,
      pendingApproval: 0,
      unassigned: 0,
    });
  });
});

describe("dedupeById", () => {
  test("quita los repetidos y conserva el orden de los demás", () => {
    const result = dedupeById([item("a", "assigned"), item("b", "assigned"), item("a", "assigned")]);
    expect(result.map((i) => i.id)).toEqual(["a", "b"]);
  });

  test("si cambió de estado entre peticiones, gana la versión con updated_at más reciente", () => {
    // La OT se devolvió para subsanar: va «hacia atrás», así que no vale el orden de los estados.
    const result = dedupeById([
      item("a", "in_progress", { updated_at: "2026-07-15T09:00:01Z" }),
      item("a", "pending_approval", { updated_at: "2026-07-15T09:00:00Z" }),
    ]);
    expect(result.map((i) => i.status)).toEqual(["in_progress"]);
  });

  test("la comparación es de instantes, no de texto", () => {
    const result = dedupeById([
      item("a", "assigned", { updated_at: "2026-07-15T09:00:00.500000Z" }),
      item("a", "in_progress", { updated_at: "2026-07-15T09:00:00Z" }),
    ]);
    expect(result.map((i) => i.status)).toEqual(["assigned"]);
  });

  test("con el mismo updated_at gana el estado más avanzado, venga en el orden que venga", () => {
    const early = item("a", "assigned");
    const late = item("a", "pending_approval");
    expect(dedupeById([early, late]).map((i) => i.status)).toEqual(["pending_approval"]);
    expect(dedupeById([late, early]).map((i) => i.status)).toEqual(["pending_approval"]);
  });
});

describe("isOverdue", () => {
  test.each(["pending", "assigned", "in_progress"] as const)("%s con fecha anterior a hoy → atrasada", (status) => {
    expect(isOverdue(item("a", status, { scheduled_date: "2026-07-14" }), TODAY)).toBe(true);
  });

  test("hoy, futura, sin fecha o con fecha ilegible → no", () => {
    for (const scheduled_date of [TODAY, "2026-07-16", null, "mañana"]) {
      expect(isOverdue(item("a", "assigned", { scheduled_date }), TODAY), String(scheduled_date)).toBe(false);
    }
  });

  test.each(["pending_approval", "completed", "cancelled"] as const)("%s nunca es atrasada", (status) => {
    expect(isOverdue(item("a", status, { scheduled_date: "2020-01-01" }), TODAY)).toBe(false);
  });

  test("devuelta para subsanar (en ejecución con bloques desbloqueados) sigue contando", () => {
    const returned = item("a", "in_progress", {
      scheduled_date: "2026-07-01",
      submitted_at: "2026-07-01T12:00:00Z",
      unlocked_blocks: ["photos"],
    });
    expect(isOverdue(returned, TODAY)).toBe(true);
  });
});

describe("«hoy» en Europe/Madrid (buildDashboard)", () => {
  const scheduled = (date: string, now: string) =>
    buildDashboard(data([item("a", "assigned", { scheduled_date: date })]), [ANA], new Date(now));

  test.each([
    // [caso, now (UTC), hoy en Madrid, fecha programada, ¿atrasada?]
    ["verano, antes de medianoche", "2026-07-14T21:59:59Z", "2026-07-14", "2026-07-14", false],
    ["verano, ya es el día siguiente", "2026-07-14T22:00:00Z", "2026-07-15", "2026-07-14", true],
    ["invierno, antes de medianoche", "2026-01-14T22:59:59Z", "2026-01-14", "2026-01-14", false],
    ["invierno, ya es el día siguiente", "2026-01-14T23:00:00Z", "2026-01-15", "2026-01-14", true],
    ["día del cambio a verano", "2026-03-28T23:30:00Z", "2026-03-29", "2026-03-28", true],
    ["tras el cambio a verano", "2026-03-29T22:30:00Z", "2026-03-30", "2026-03-29", true],
    ["día del cambio a invierno", "2026-10-24T22:30:00Z", "2026-10-25", "2026-10-24", true],
    ["tras el cambio a invierno, aún no", "2026-10-25T22:30:00Z", "2026-10-25", "2026-10-25", false],
  ])("%s", (_name, now, today, date, overdue) => {
    const dashboard = scheduled(date, now);
    expect(dashboard.today).toBe(today);
    expect(dashboard.attention).toHaveLength(overdue ? 1 : 0);
    expect(dashboard.planning).toEqual({
      overdue: overdue ? 1 : 0,
      today: overdue ? 0 : 1,
      upcoming: 0,
      undated: 0,
    });
  });
});

describe("attentionRows", () => {
  const keys = (rows: ReturnType<typeof attentionRows>) => rows.map((r) => `${r.kind}:${r.item.id}`);

  test("solo dos tipos: primero listas para aprobar y después atrasadas", () => {
    const rows = attentionRows(
      [
        item("late", "assigned", { scheduled_date: "2026-01-01" }),
        item("ready", "pending_approval", { submitted_at: "2026-07-15T08:00:00Z" }),
        item("today", "assigned", { scheduled_date: TODAY }),
        item("future", "in_progress", { scheduled_date: "2026-08-01" }),
        item("nodate", "pending", { scheduled_date: null }),
        item("done", "completed", { scheduled_date: "2026-01-01" }),
        item("void", "cancelled", { scheduled_date: "2026-01-01" }),
      ],
      TODAY,
    );
    expect(keys(rows)).toEqual(["ready:ready", "overdue:late"]);
  });

  test("una pendiente de aprobación con fecha pasada sale una sola vez y como lista para aprobar", () => {
    const rows = attentionRows(
      [item("a", "pending_approval", { scheduled_date: "2026-01-01", submitted_at: "2026-07-15T08:00:00Z" })],
      TODAY,
    );
    expect(keys(rows)).toEqual(["ready:a"]);
  });

  test("listas para aprobar: la de submitted_at más antiguo arriba; sin submitted_at, al final", () => {
    const rows = attentionRows(
      [
        item("sin", "pending_approval", { submitted_at: null }),
        item("nueva", "pending_approval", { submitted_at: "2026-07-15T08:00:00.100000Z" }),
        item("vieja", "pending_approval", { submitted_at: "2026-07-15T08:00:00Z" }),
      ],
      TODAY,
    );
    expect(keys(rows)).toEqual(["ready:vieja", "ready:nueva", "ready:sin"]);
  });

  test("atrasadas: la de scheduled_date más antigua arriba", () => {
    const rows = attentionRows(
      [
        item("b", "pending", { scheduled_date: "2026-07-10" }),
        item("c", "in_progress", { scheduled_date: "2026-07-14" }),
        item("a", "assigned", { scheduled_date: "2025-12-31" }),
      ],
      TODAY,
    );
    expect(keys(rows)).toEqual(["overdue:a", "overdue:b", "overdue:c"]);
  });

  test("desempate estable: por created_at y después por id, sin depender del orden de llegada", () => {
    const items = [
      item("z", "assigned", { scheduled_date: "2026-07-10", created_at: "2026-07-01T08:00:00Z" }),
      item("b", "assigned", { scheduled_date: "2026-07-10", created_at: "2026-07-02T08:00:00Z" }),
      item("a", "assigned", { scheduled_date: "2026-07-10", created_at: "2026-07-02T08:00:00Z" }),
      item("r2", "pending_approval", { submitted_at: "2026-07-15T08:00:00Z" }),
      item("r1", "pending_approval", { submitted_at: "2026-07-15T08:00:00Z" }),
    ];
    const expected = ["ready:r1", "ready:r2", "overdue:z", "overdue:a", "overdue:b"];
    expect(keys(attentionRows(items, TODAY))).toEqual(expected);
    expect(keys(attentionRows([...items].reverse(), TODAY))).toEqual(expected);
  });

  test("sin límite de filas y sin modificar la lista recibida", () => {
    const items = Array.from({ length: 150 }, (_, i) =>
      item(`wo-${String(i).padStart(3, "0")}`, "assigned", { scheduled_date: "2026-07-01" }),
    ).reverse();
    const first = items[0]!.id;
    expect(attentionRows(items, TODAY)).toHaveLength(150);
    expect(items[0]!.id).toBe(first);
  });
});

describe("planningCounts", () => {
  test("cuenta solo las OT sin enviar en atrasadas, hoy, próximas y sin fecha", () => {
    expect(
      planningCounts(
        [
          item("1", "pending", { scheduled_date: "2026-07-14" }),
          item("2", "assigned", { scheduled_date: TODAY }),
          item("3", "in_progress", { scheduled_date: TODAY }),
          item("4", "assigned", { scheduled_date: "2026-07-16" }),
          item("5", "pending", { scheduled_date: null }),
          item("6", "in_progress", { scheduled_date: null }),
          item("7", "pending_approval", { scheduled_date: "2026-07-14" }),
          item("8", "completed", { scheduled_date: TODAY }),
          item("9", "cancelled", { scheduled_date: null }),
        ],
        TODAY,
      ),
    ).toEqual({ overdue: 1, today: 2, upcoming: 1, undated: 2 });
  });

  test("sin OT, todo cero", () => {
    expect(planningCounts([], TODAY)).toEqual({ overdue: 0, today: 0, upcoming: 0, undated: 0 });
  });
});

describe("technicianRows", () => {
  test("una fila por técnico activo, en el orden recibido, aunque esté a cero", () => {
    expect(technicianRows([], [BEA, ANA])).toEqual([
      { kind: "technician", id: BEA.id, name: BEA.name, assigned: 0, inProgress: 0, submitted: 0 },
      { kind: "technician", id: ANA.id, name: ANA.name, assigned: 0, inProgress: 0, submitted: 0 },
    ]);
  });

  test("Asignadas = assigned, En ejecución = in_progress, Enviadas = solo pending_approval", () => {
    const [row] = technicianRows(
      [
        item("1", "assigned"),
        item("2", "assigned"),
        item("3", "in_progress"),
        item("4", "pending_approval"),
        item("5", "completed", { submitted_at: "2026-07-01T08:00:00Z" }),
        // Devuelta para subsanar: ya se envió una vez, pero ahora está en ejecución.
        item("6", "in_progress", { submitted_at: "2026-07-01T08:00:00Z" }),
        item("7", "pending"),
        item("8", "cancelled"),
      ],
      [ANA],
    );
    expect(row).toEqual({ kind: "technician", id: ANA.id, name: ANA.name, assigned: 2, inProgress: 2, submitted: 1 });
  });

  test("técnicos desactivados: se suman en una sola fila «no disponible», al final", () => {
    const rows = technicianRows(
      [
        item("1", "assigned", { assigned_technician_id: GONE_ID }),
        item("2", "in_progress", { assigned_technician_id: OTHER_GONE_ID }),
        item("3", "pending_approval", { assigned_technician_id: GONE_ID }),
        item("4", "assigned", { assigned_technician_id: ANA.id }),
      ],
      [ANA],
    );
    expect(rows).toHaveLength(2);
    expect(rows[1]).toEqual({ kind: "unavailable", assigned: 1, inProgress: 1, submitted: 1 });
  });

  test("sin OT de técnicos desactivados no hay fila «no disponible»; las OT sin técnico no cuentan", () => {
    const rows = technicianRows(
      [
        item("1", "pending", { assigned_technician_id: null }),
        item("2", "assigned", { assigned_technician_id: null }),
        // No suma en ninguna columna: no debe crear una fila a cero.
        item("3", "completed", { assigned_technician_id: GONE_ID }),
      ],
      [ANA],
    );
    expect(rows).toEqual([
      { kind: "technician", id: ANA.id, name: ANA.name, assigned: 0, inProgress: 0, submitted: 0 },
    ]);
  });
});

describe("buildDashboard", () => {
  const totals = { pending: 1, assigned: 2, in_progress: 0, pending_approval: 0 };

  test("las cifras salen de total, no de las filas cargadas", () => {
    const dashboard = buildDashboard(
      data([], { totals: { pending: 1200, assigned: 3, in_progress: 2, pending_approval: 1 } }),
      [ANA],
      NOW,
    );
    expect(dashboard.figures).toEqual({ open: 1206, inProgress: 2, pendingApproval: 1, unassigned: 1200 });
  });

  test("los duplicados no cuentan dos veces en atención, barra ni técnicos", () => {
    const twice = [
      item("a", "assigned", { scheduled_date: "2026-07-01", updated_at: "2026-07-15T08:00:00Z" }),
      item("a", "in_progress", { scheduled_date: "2026-07-01", updated_at: "2026-07-15T09:00:00Z" }),
    ];
    const dashboard = buildDashboard(data(twice, { totals }), [ANA], NOW);
    expect(dashboard.attention).toHaveLength(1);
    expect(dashboard.planning).toEqual({ overdue: 1, today: 0, upcoming: 0, undated: 0 });
    expect(dashboard.technicians).toEqual([
      { kind: "technician", id: ANA.id, name: ANA.name, assigned: 0, inProgress: 1, submitted: 0 },
    ]);
  });

  test("truncado: sin barra ni técnicos; la atención conserva lo cargado y las cifras siguen exactas", () => {
    const dashboard = buildDashboard(
      data([item("a", "assigned", { scheduled_date: "2026-07-01" })], {
        totals: { pending: 0, assigned: 5000, in_progress: 0, pending_approval: 0 },
        truncated: true,
      }),
      [ANA],
      NOW,
    );
    expect(dashboard.truncated).toBe(true);
    expect(dashboard.planning).toBeNull();
    expect(dashboard.technicians).toBeNull();
    expect(dashboard.attention).toHaveLength(1);
    expect(dashboard.figures.open).toBe(5000);
  });
});
