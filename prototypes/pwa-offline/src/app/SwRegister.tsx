"use client";

import { useEffect } from "react";

// Registra el Service Worker solo en producción (el SW se prueba siempre con build + start).
export function SwRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then(async () => {
        const reg = await navigator.serviceWorker.ready;
        // Pasa al SW los recursos ya cargados para que los guarde (cubre fragmentos dinámicos).
        const urls = performance.getEntriesByType("resource").map((e) => e.name);
        reg.active?.postMessage({ type: "cache-urls", urls });
      })
      .catch(() => undefined);
  }, []);
  return null;
}
