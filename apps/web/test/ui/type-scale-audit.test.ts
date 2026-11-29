import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

// A5: auditoría de tamaños mínimos con los valores reales. Mínimos del Manual de marca v1.3 (§4):
// 12 px en etiquetas y pies (label, caption); 14 px en tarjetas y tablas (body-sm); 16 px en texto
// corrido (body). Un dato (huella, cifras) no es una etiqueta: mínimo 14 px.
const root = path.resolve(import.meta.dirname, "../..");
const tokens = readFileSync(path.resolve(root, "../../packages/tokens/tokens.css"), "utf8");
const px = (name: string): number => {
  const match = new RegExp(`--text-${name}:\\s*(\\d+)px`).exec(tokens);
  if (!match) throw new Error(`token --text-${name} no encontrado`);
  return Number(match[1]);
};
const source = (file: string) => readFileSync(path.resolve(root, "src", file), "utf8");

// Tamaño real de la línea que contiene `anchor`: el token text-* de esa línea, o body (16) si no lleva.
function sizeOf(file: string, anchor: string): number {
  const line = source(file)
    .split("\n")
    .find((l) => l.includes(anchor));
  if (!line) throw new Error(`${anchor} no está en ${file}`);
  const match = /\btext-(label|caption|body-sm|body)\b/.exec(line);
  return px(match ? match[1]! : "body");
}

const CHECKS: ReadonlyArray<[string, string, string, number]> = [
  ["chip de estado", "components/StatusBadge.tsx", "rounded-pill", 12],
  ["huella (AcceptanceCard)", "components/manager/report/AcceptanceCard.tsx", "fingerprint", 14],
  ["huella (técnico)", "components/technician/ClientAcceptanceSection.tsx", "{item.value}", 16],
  ["etiqueta de ficha (DetailList)", "components/manager/DetailList.tsx", "<dt", 12],
  ["etiqueta de conformidad (gerente)", "components/manager/report/AcceptanceCard.tsx", "<dt", 12],
  ["etiqueta de conformidad (técnico)", "components/technician/ClientAcceptanceSection.tsx", "<dt", 12],
  ["cliente de la tarjeta", "components/technician/WorkOrderCard.tsx", "workOrder.customer_name", 16],
  ["instalación de la tarjeta", "components/technician/WorkOrderCard.tsx", "{installation}", 14],
  ["equipo de la tarjeta", "components/technician/WorkOrderCard.tsx", "equipmentLine(item)", 14],
  ["fecha de la tarjeta", "components/technician/WorkOrderCard.tsx", "{dateText}", 14],
  ["población (tarjeta del gerente)", "components/manager/ManagerWorkOrdersView.tsx", "data-city", 14],
  ["fecha (tarjeta del gerente)", "components/manager/ManagerWorkOrdersView.tsx", "data-date", 14],
  ["número de OT", "components/WorkOrderNumber.tsx", "<span", 14],
];

describe("tamaños mínimos reales (px)", () => {
  test.each(CHECKS)("%s ≥ mínimo", (_name, file, anchor, min) => {
    expect(sizeOf(file, anchor)).toBeGreaterThanOrEqual(min);
  });
});

// Dashboard del gerente (B1). Aquí el token tiene que estar escrito en la línea: sin él no se da por
// bueno el 16 px heredado.
const DASHBOARD = "components/manager/dashboard/";
function declaredSize(file: string, anchor: string): number {
  const line = source(file)
    .split("\n")
    .find((l) => l.includes(anchor));
  if (!line) throw new Error(`${anchor} no está en ${file}`);
  const match = /\btext-(?:(label|caption|body-sm|body)\b|\[(\d+)px\])/.exec(line);
  if (!match) throw new Error(`${anchor} sin tamaño declarado en ${file}`);
  return match[2] ? Number(match[2]) : px(match[1]!);
}

const DASHBOARD_CHECKS: ReadonlyArray<[string, string, string, number]> = [
  ["empresa y fecha", "components/manager/PageHeader.tsx", "{subtitle}", 16],
  ["etiqueta de cifra", `${DASHBOARD}SummaryCards.tsx`, "{t(figure.key)}", 12],
  ["cifra", `${DASHBOARD}SummaryCards.tsx`, "{format.number(figures[figure.key])}", 28],
  ["fila de atención", `${DASHBOARD}AttentionList.tsx`, "data-row-text", 14],
  ["atención vacía", `${DASHBOARD}AttentionList.tsx`, "{t(\"empty\")}", 14],
  ["lista incompleta", `${DASHBOARD}AttentionList.tsx`, "bg-estado-aviso-fondo", 14],
  ["leyenda de la barra", `${DASHBOARD}PlanningBar.tsx`, "data-planning-legend", 14],
  ["barra vacía", `${DASHBOARD}PlanningBar.tsx`, "{t(\"empty\")}", 14],
  ["sin fecha", `${DASHBOARD}PlanningBar.tsx`, "{t(\"undated\"", 14],
  ["cabecera de la tabla", `${DASHBOARD}TechnicianTable.tsx`, "const HEAD", 12],
  ["nombre del técnico", `${DASHBOARD}TechnicianTable.tsx`, "const NAME", 14],
  ["cifra de la tabla", `${DASHBOARD}TechnicianTable.tsx`, "const CELL", 14],
  ["sin técnicos", `${DASHBOARD}TechnicianTable.tsx`, "{t(\"empty\")}", 14],
  ["aviso de bloque no calculable", `${DASHBOARD}TooManyNotice.tsx`, "data-notice", 14],
];

describe("tamaños mínimos del dashboard (px)", () => {
  test.each(DASHBOARD_CHECKS)("%s ≥ mínimo", (_name, file, anchor, min) => {
    expect(declaredSize(file, anchor)).toBeGreaterThanOrEqual(min);
  });
});

// Menú de usuario compacto: filas y nombre a 14 px; rol y empresa, líneas secundarias, a 12 px. Con
// el token escrito en la línea.
const PANEL = "components/user-menu/UserMenuPanel.tsx";
const USER_MENU_CHECKS: ReadonlyArray<[string, string, string, number]> = [
  ["todas las filas", "components/user-menu/MenuRow.tsx", "const ROW", 14],
  ["inicial del avatar", PANEL, "inline-flex size-10", 14],
  ["nombre", PANEL, "data-user-name", 14],
  ["rol y empresa", PANEL, "const HEADER_LINE", 12],
  ["aviso de error", PANEL, "const ALERT", 14],
];

describe("tamaños del menú de usuario (px)", () => {
  test.each(USER_MENU_CHECKS)("%s: tamaño pedido", (_name, file, anchor, expected) => {
    expect(declaredSize(file, anchor)).toBe(expected);
  });
});
