import type { Role } from "./access";

// Menú del panel del gerente (A2). Solo rutas que existen. Lógica pura, sin textos visibles:
// las etiquetas salen del catálogo `Manager.nav` por `key`.
export type NavKey = "dashboard" | "workOrders" | "customers" | "myWorkOrders";
export type NavItem = {
  key: NavKey;
  href: string;
  // Dashboard solo se marca en su ruta exacta; el resto, también en sus rutas hijas.
  match: "exact" | "prefix";
  // Rutas hijas que también marcan el ítem (las instalaciones y equipos cuelgan de un cliente).
  alsoPrefixes?: readonly string[];
  // Contador que se pinta junto a la etiqueta; «pending» = OT pendientes de aprobar.
  badge?: "pending";
};

export const MANAGER_NAV: readonly NavItem[] = [
  { key: "dashboard", href: "/manager", match: "exact" },
  { key: "workOrders", href: "/manager/work-orders", match: "prefix", badge: "pending" },
  { key: "customers", href: "/manager/customers", match: "prefix", alsoPrefixes: ["/manager/installations"] },
];

export const TECHNICIAN_NAV_ITEM: NavItem = { key: "myWorkOrders", href: "/technician", match: "prefix" };

function underPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isNavActive(pathname: string, item: NavItem): boolean {
  if (item.match === "exact") return pathname === item.href;
  return [item.href, ...(item.alsoPrefixes ?? [])].some((prefix) => underPrefix(pathname, prefix));
}

// «Mis OT» va aparte, al final, y solo para quien también es técnico.
export function navItemsFor(roles: readonly Role[]): { main: readonly NavItem[]; extra: readonly NavItem[] } {
  return { main: MANAGER_NAV, extra: roles.includes("technician") ? [TECHNICIAN_NAV_ITEM] : [] };
}

// Texto del contador de pendientes: nada con null o 0; «99+» desde 100.
export function formatPendingCount(count: number | null): string | null {
  if (count === null || count <= 0) return null;
  return count > 99 ? "99+" : String(count);
}
