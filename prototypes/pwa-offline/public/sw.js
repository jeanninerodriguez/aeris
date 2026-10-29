/* Service Worker a mano (prototipo T13). Sin Workbox ni Serwist.
 *
 * Estrategia:
 *  - Instalación: descarga "/" y "/received", las guarda y guarda también los
 *    recursos /_next/static/*
 *    que aparecen en su HTML, más iconos y manifiesto.
 *  - Navegaciones (HTML): caché primero + revalidación en segundo plano (stale-while-revalidate).
 *    Abre al instante sin red; la copia se refresca cuando hay red. Si la ruta no está en
 *    caché y no hay red, se devuelve "/".
 *  - /_next/static/*: caché primero (los nombres llevan hash, son inmutables).
 *  - /api/*: nunca se intercepta (la cola de Dexie es quien reintenta).
 *  - Mensaje "cache-urls": la página envía los recursos que ha cargado, para cubrir los
 *    fragmentos que el HTML no menciona.
 */
const VERSION = "v1";
const CACHE = "aeris-proto-" + VERSION;
const CORE = ["/icon-192.png", "/icon-512.png", "/apple-touch-icon.png", "/manifest.webmanifest"];

async function cacheAssetsFrom(html, cache) {
  const found = new Set(html.match(/\/_next\/static\/[A-Za-z0-9_\-./%~]+/g) || []);
  await Promise.all(
    [...found].map(async (url) => {
      if (await cache.match(url)) return;
      try {
        const res = await fetch(url);
        if (res.ok) await cache.put(url, res);
      } catch {
        /* se reintentará en la siguiente revalidación */
      }
    }),
  );
}

// Páginas HTML que se guardan al instalar (cada una cita sus propios chunks).
const PAGES = ["/", "/received"];

async function refreshPages() {
  const cache = await caches.open(CACHE);
  for (const page of PAGES) {
    const res = await fetch(page, { cache: "reload" });
    if (!res.ok) throw new Error(page + " " + res.status);
    const html = await res.clone().text();
    await cache.put(page, res);
    await cacheAssetsFrom(html, cache);
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(CORE);
      await refreshPages();
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "cache-urls" || !Array.isArray(data.urls)) return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      for (const u of data.urls) {
        const url = new URL(u, self.location.origin);
        if (url.origin !== self.location.origin) continue;
        if (!url.pathname.startsWith("/_next/static/")) continue;
        if (await cache.match(url.pathname)) continue;
        try {
          const res = await fetch(url.pathname);
          if (res.ok) await cache.put(url.pathname, res);
        } catch {
          /* sin red: nada que hacer */
        }
      }
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const cached = (await cache.match(req, { ignoreSearch: true })) || null;
        const revalidate = fetch(req, { cache: "reload" })
          .then(async (res) => {
            if (res.ok) {
              const html = await res.clone().text();
              await cache.put(url.pathname, res);
              await cacheAssetsFrom(html, cache);
            }
            return res;
          })
          .catch(() => null);
        if (cached) {
          event.waitUntil(revalidate);
          return cached;
        }
        const fresh = await revalidate;
        return fresh || (await cache.match("/")) || Response.error();
      })(),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/") || CORE.includes(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const cached = await cache.match(url.pathname);
        if (cached) return cached;
        const res = await fetch(req);
        if (res.ok) await cache.put(url.pathname, res.clone());
        return res;
      })(),
    );
  }
});
