# packages/api-client

Cliente generado a partir del OpenAPI de la API: tipos TypeScript, funciones `fetch`, esquemas Zod y
hooks de TanStack Query, todo con [orval](https://orval.dev). **`src/generated/` no se edita a
mano**; `openapi.json` tampoco (lo escribe `apps/api/scripts/export_openapi.py`). Ambos van en Git.

```bash
cd ~/aeris
pnpm api-client                          # exporta el OpenAPI y regenera el cliente (un paso)
pnpm --filter @aeris/api-client generate # solo regenera desde openapi.json
pnpm --filter @aeris/api-client typecheck
```

Entradas del paquete:

| Importación | Contenido |
|---|---|
| `@aeris/api-client/fetch` | Funciones `fetch` para Server Components. Leen `API_URL` (solo servidor, sin barra final). No lanzan error con códigos de error documentados (p. ej. 503): devuelven `{ data, status, headers }`. |
| `@aeris/api-client/zod` | Esquemas Zod de las respuestas. |
| `@aeris/api-client/query` | Hooks de TanStack Query (solo generados; el `QueryClientProvider` y su uso llegan en E1). |
| `@aeris/api-client/model` | Tipos de los modelos. |

`zod` y `@tanstack/react-query` son peerDependencies con versión exacta, igual que en `apps/web`:
así hay una sola copia de cada uno. `esbuild` (dependencia de orval) tiene los scripts de
instalación desactivados en `pnpm-workspace.yaml`; la generación funciona sin ellos.
