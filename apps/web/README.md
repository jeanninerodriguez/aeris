# apps/web

PWA del técnico y panel del gerente (Next.js, App Router, TypeScript, Tailwind). Una sola app con
rutas por rol.

## Estado

Next.js 16.4.3, React 19.3.1, TypeScript estricto, Tailwind 4.3.3, next-intl 4.14.9 (catálogos es /
en), `@aeris/tokens` y `@aeris/api-client` (workspace). Todavía no hay Service Worker/PWA, ni uso de
TanStack Query (falta el `QueryClientProvider`), ni Vitest: los tests actuales usan `node --test`.

- Tipografías: `next/font/google` autoalojadas (Montserrat 600/700 en `--font-titulos`, Inter
  400/600/700 en `--font-texto`). Se descargan al compilar; no hay llamadas a Google al ejecutar.
- Tema: sigue a `prefers-color-scheme`; `<html data-theme="light|dark">` lo fuerza. La elección del
  selector se guarda en la cookie `aeris_theme`.
- Idioma y tema: se eligen en el menú de usuario (en el login, con dos interruptores). El idioma se
  guarda en la cookie `NEXT_LOCALE`.
- Puntos de corte: `sm` 360, `md` 768, `lg` 1024 px (sustituyen a los de Tailwind).
- Foco visible de 2 px (`--focus-ring`) y utilidad `touch-target` (mínimo 44 px).
- Los textos visibles están en `messages/es.json` y `messages/en.json`, nunca en el código.
- `/status` muestra si la API responde (consulta `API_URL` en cada petición, solo desde el servidor);
  necesita la API en marcha para mostrar «disponible».

## En contenedor

`apps/web/Dockerfile` construye la web con salida `standalone` (perfil `stack` de Compose, puerto
`127.0.0.1:3000`). En el contenedor `API_URL` es `http://api:8000`. Detalle y pruebas en
[`infra/README.md`](../../infra/README.md).

## Comandos

Desde la raíz del repositorio:

```bash
pnpm install
cp -n apps/web/.env.example apps/web/.env.local   # solo la primera vez; define API_URL
pnpm --filter @aeris/web dev          # http://localhost:3000
pnpm --filter @aeris/web lint
pnpm --filter @aeris/web typecheck
pnpm --filter @aeris/web test         # node --test sobre apps/web/test
pnpm --filter @aeris/web build
```
