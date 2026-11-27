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
  ["instalación (tarjeta del gerente)", "components/manager/ManagerWorkOrdersView.tsx", "{installation}", 14],
  ["número de OT", "components/WorkOrderNumber.tsx", "<span", 14],
];

describe("tamaños mínimos reales (px)", () => {
  test.each(CHECKS)("%s ≥ mínimo", (_name, file, anchor, min) => {
    expect(sizeOf(file, anchor)).toBeGreaterThanOrEqual(min);
  });
});
