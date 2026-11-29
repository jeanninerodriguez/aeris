import type { ReactNode } from "react";

// Iconos de línea (16 px por defecto; 20 px los de navegación), decorativos (aria-hidden): el nombre accesible lo da el texto o el
// aria-label del botón que los contiene. Usan currentColor, así que siguen el color del texto.
function Icon({ children, size = 16 }: Readonly<{ children: ReactNode; size?: number }>) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      {children}
    </svg>
  );
}

export function MonitorIcon() {
  return (
    <Icon>
      <rect x="1.75" y="2.5" width="12.5" height="8.5" rx="1" />
      <path d="M5.5 14h5M8 11v3" />
    </Icon>
  );
}

export function SunIcon() {
  return (
    <Icon>
      <circle cx="8" cy="8" r="2.75" />
      <path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1.05 1.05M11.55 11.55l1.05 1.05M3.4 12.6l1.05-1.05M11.55 4.45l1.05-1.05" />
    </Icon>
  );
}

export function MoonIcon() {
  return (
    <Icon>
      <path d="M13.5 9.6A5.75 5.75 0 0 1 6.4 2.5a5.75 5.75 0 1 0 7.1 7.1Z" />
    </Icon>
  );
}

export function LogOutIcon() {
  return (
    <Icon>
      <path d="M6 2.5H3.5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1H6M10.5 5 13.5 8l-3 3M13.5 8H6" />
    </Icon>
  );
}

// Navegación (20 px): panel, órdenes de trabajo, clientes y «Mis OT».
export function DashboardIcon() {
  return (
    <Icon size={20}>
      <rect x="2" y="2" width="5" height="6" rx="1" />
      <rect x="9" y="2" width="5" height="3.5" rx="1" />
      <rect x="9" y="7.5" width="5" height="6.5" rx="1" />
      <rect x="2" y="10" width="5" height="4" rx="1" />
    </Icon>
  );
}

export function ClipboardIcon() {
  return (
    <Icon size={20}>
      <rect x="3" y="2.5" width="10" height="11.5" rx="1.25" />
      <path d="M6 2.5v-1h4v1M5.5 7h5M5.5 10h3.5" />
    </Icon>
  );
}

export function UsersIcon() {
  return (
    <Icon size={20}>
      <circle cx="6" cy="5.5" r="2.25" />
      <path d="M1.75 13.5a4.25 4.25 0 0 1 8.5 0M10.5 3.5a2.25 2.25 0 0 1 0 4.25M12 9.5a4 4 0 0 1 2.25 4" />
    </Icon>
  );
}

export function WrenchIcon() {
  return (
    <Icon size={20}>
      <path d="M10.5 2a3.5 3.5 0 0 0-3.1 4.9L2.5 11.8a1.4 1.4 0 0 0 2 2l4.9-4.9A3.5 3.5 0 0 0 14 5.5l-2.1 2.1-2-.5-.5-2L11.5 2.9A3.5 3.5 0 0 0 10.5 2Z" />
    </Icon>
  );
}

export function GlobeIcon() {
  return (
    <Icon>
      <circle cx="8" cy="8" r="6.25" />
      <path d="M1.75 8h12.5M8 1.75c1.75 1.7 2.5 3.8 2.5 6.25S9.75 12.55 8 14.25C6.25 12.55 5.5 10.45 5.5 8S6.25 3.45 8 1.75Z" />
    </Icon>
  );
}

export function ChevronLeftIcon() {
  return (
    <Icon>
      <path d="M10 3.5 5.5 8l4.5 4.5" />
    </Icon>
  );
}

export function ChevronRightIcon() {
  return (
    <Icon>
      <path d="m6 3.5 4.5 4.5L6 12.5" />
    </Icon>
  );
}

export function ChevronDownIcon() {
  return (
    <Icon>
      <path d="M3.5 6 8 10.5 12.5 6" />
    </Icon>
  );
}

export function SearchIcon() {
  return (
    <Icon size={20}>
      <circle cx="7" cy="7" r="4.5" />
      <path d="m10.25 10.25 3.5 3.5" />
    </Icon>
  );
}

export function PlusIcon() {
  return (
    <Icon size={20}>
      <path d="M8 3v10M3 8h10" />
    </Icon>
  );
}

export function WarningIcon() {
  return (
    <Icon>
      <path d="M8 2.25 14.5 13.5h-13L8 2.25ZM8 6.5v3M8 11.5v.01" />
    </Icon>
  );
}
