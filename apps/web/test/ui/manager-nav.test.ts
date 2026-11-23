import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { MANAGER_NAV, TECHNICIAN_NAV_ITEM, formatPendingCount, isNavActive, navItemsFor } from "@/lib/manager-nav";

const item = (key: string) => MANAGER_NAV.find((i) => i.key === key)!;

describe("isNavActive", () => {
  test("Dashboard solo con coincidencia exacta", () => {
    expect(isNavActive("/manager", item("dashboard"))).toBe(true);
    expect(isNavActive("/manager/work-orders", item("dashboard"))).toBe(false);
    expect(isNavActive("/manager/customers", item("dashboard"))).toBe(false);
  });

  test("Órdenes de trabajo por prefijo (listado, alta y ficha)", () => {
    for (const p of ["/manager/work-orders", "/manager/work-orders/new", "/manager/work-orders/abc"]) {
      expect(isNavActive(p, item("workOrders"))).toBe(true);
    }
    expect(isNavActive("/manager/work-orders-x", item("workOrders"))).toBe(false);
  });

  test("Clientes incluye las instalaciones y equipos que cuelgan de un cliente", () => {
    for (const p of [
      "/manager/customers",
      "/manager/customers/new",
      "/manager/customers/abc/installations/new",
      "/manager/installations/abc",
      "/manager/installations/abc/equipment/new",
    ]) {
      expect(isNavActive(p, item("customers"))).toBe(true);
    }
    expect(isNavActive("/manager/work-orders", item("customers"))).toBe(false);
  });

  test("Mis OT por prefijo de /technician", () => {
    expect(isNavActive("/technician", TECHNICIAN_NAV_ITEM)).toBe(true);
    expect(isNavActive("/technician/work-orders/abc", TECHNICIAN_NAV_ITEM)).toBe(true);
    expect(isNavActive("/manager", TECHNICIAN_NAV_ITEM)).toBe(false);
  });
});

describe("ítems del menú", () => {
  test("solo rutas que existen, en este orden", () => {
    expect(MANAGER_NAV.map((i) => i.key)).toEqual(["dashboard", "workOrders", "customers"]);
    const app = path.resolve(import.meta.dirname, "../../src/app/(app)");
    for (const i of [...MANAGER_NAV, TECHNICIAN_NAV_ITEM]) {
      expect(existsSync(path.join(app, i.href, "page.tsx")), i.href).toBe(true);
    }
  });

  test("«Mis OT» aparece aparte y solo con rol de técnico", () => {
    expect(navItemsFor(["manager"]).extra).toEqual([]);
    expect(navItemsFor(["admin"]).extra).toEqual([]);
    expect(navItemsFor(["manager", "technician"]).extra).toEqual([TECHNICIAN_NAV_ITEM]);
    expect(navItemsFor(["admin", "technician"]).main).toEqual(MANAGER_NAV);
  });
});

describe("contador de pendientes (badge)", () => {
  test("solo «Órdenes de trabajo» lleva el contador, en el panel y en «Mis OT»", () => {
    const { main, extra } = navItemsFor(["manager", "technician"]);
    const withBadge = [...main, ...extra].filter((i) => i.badge === "pending").map((i) => i.key);
    expect(withBadge).toEqual(["workOrders"]);
    expect(navItemsFor(["admin"]).main.filter((i) => i.badge)).toHaveLength(1);
  });
});

describe("formatPendingCount", () => {
  test("sin contador con null o 0; número tal cual hasta 99; «99+» desde 100", () => {
    expect(formatPendingCount(null)).toBeNull();
    expect(formatPendingCount(0)).toBeNull();
    expect(formatPendingCount(1)).toBe("1");
    expect(formatPendingCount(99)).toBe("99");
    expect(formatPendingCount(100)).toBe("99+");
    expect(formatPendingCount(4000)).toBe("99+");
  });
});
