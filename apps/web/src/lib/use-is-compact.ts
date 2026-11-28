import { useSyncExternalStore } from "react";

// Punto de corte `md` del Manual de marca (globals.css): por debajo, vista de móvil.
const MD_BREAKPOINT_PX = 768;

function subscribe(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}
const getCompact = () => window.innerWidth < MD_BREAKPOINT_PX;
const getServerCompact = () => false;

export function useIsCompact(): boolean {
  return useSyncExternalStore(subscribe, getCompact, getServerCompact);
}
