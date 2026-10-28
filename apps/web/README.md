# apps/web

PWA del técnico y panel del gerente (Next.js, App Router, TypeScript, Tailwind). Una sola app con
rutas por rol.

## Estado (T08, entrega 2)

Base de arranque: Next.js 16.4.3, React 19.3.1, TypeScript estricto, Tailwind 4.3.3 y
`@aeris/tokens` (workspace). Fuera de esta entrega: next-intl, Service Worker/PWA, cliente OpenAPI,
Vitest, selector de idioma y de tema, página de estado de la API.

- Tipografías: `next/font/google` autoalojadas (Montserrat 600/700 en `--font-titulos`, Inter
  400/600/700 en `--font-texto`). Se descargan al compilar; no hay llamadas a Google al ejecutar.
- Tema: sigue a `prefers-color-scheme`; `<html data-theme="light|dark">` lo fuerza.
- Puntos de corte: `sm` 360, `md` 768, `lg` 1024 px (sustituyen a los de Tailwind).
- Foco visible de 2 px (`--focus-ring`) y utilidad `touch-target` (mínimo 44 px).
- Los textos de `src/app/page.tsx` son provisionales; irán a los catálogos con next-intl.

## Comandos

Desde la raíz del repositorio:

```bash
pnpm install
pnpm --filter @aeris/web dev          # http://localhost:3000
pnpm --filter @aeris/web lint
pnpm --filter @aeris/web typecheck
pnpm --filter @aeris/web build
```
