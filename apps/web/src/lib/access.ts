import type { MeResponse } from "@aeris/api-client/model";

export type Role = MeResponse["roles"][number];

// Áreas de la app (una sola base de código, rutas por rol). Mapa simple de prefijo de ruta a roles.
// Panel del gerente: Administrador y Gerente. PWA del técnico: Técnico. Quien tenga varios roles
// accede a todas las áreas que alguno de sus roles permite. La API sigue siendo quien decide de verdad
// (CLAUDE.md §7.3): esto solo evita mostrar pantallas que no se pueden usar.
export const AREAS = {
  manager: { path: "/manager", roles: ["admin", "manager"] },
  technician: { path: "/technician", roles: ["technician"] },
} as const satisfies Record<string, { path: string; roles: readonly Role[] }>;

export type AreaKey = keyof typeof AREAS;

export const LOGIN_PATH = "/login";

export function canAccessArea(roles: readonly Role[], area: AreaKey): boolean {
  const allowed: readonly Role[] = AREAS[area].roles;
  return roles.some((role) => allowed.includes(role));
}

export function accessibleAreas(roles: readonly Role[]): AreaKey[] {
  return (Object.keys(AREAS) as AreaKey[]).filter((area) => canAccessArea(roles, area));
}

// Inicio por defecto: el panel si hay rol de gestión; si no, la app del técnico; sin roles útiles,
// null (no hay zona que mostrar).
export function homePathForRoles(roles: readonly Role[]): string | null {
  const [first] = accessibleAreas(roles);
  return first ? AREAS[first].path : null;
}
