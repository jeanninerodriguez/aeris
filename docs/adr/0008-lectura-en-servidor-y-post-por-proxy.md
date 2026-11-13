# ADR 0008 · Lectura en servidor y POST por el proxy (web, V0)

- **Estado:** aceptada (provisional; se revisa en E4)
- **Fecha:** 2026-11-13

## Contexto

El cliente generado en `packages/api-client` construye la URL con `process.env.API_URL`, que solo
existe en el servidor, y no añade la cabecera CSRF. No sirve tal cual en el navegador. S2 y S4
(«Mis OT») necesitan leer y, en un caso, mutar (`start`). Además, el listado de la API admite un solo
valor de `status` y un gerente que también es técnico recibe todas las OT de la empresa.

## Decisión

- Las pantallas leen en Server Components con `src/lib/api-server.ts` (cookie de sesión, sin caché).
- Las mutaciones salen del navegador con `POST` por el proxy `/api/*` y doble envío CSRF
  (`lib/submit.ts`, `lib/csrf.ts`). Tras el éxito se refrescan los datos del servidor; el cliente
  nunca cambia un estado por su cuenta.
- «Mis OT» pide `assigned`, `in_progress` y `pending_approval` por separado (páginas de 100, máximo 10
  por estado) y filtra por `assigned_technician_id` en la web. Si llega al tope, avisa con `truncated`.
  Este filtro es solo de V0 y no es una medida de seguridad: la API ya limita al técnico a lo suyo.

## Alternativas descartadas

- Usar el cliente generado en el navegador: sin `API_URL` ni CSRF, y habría que tocar lo generado.
- Escribir `fetch` a mano para cada lectura en cliente: duplica contratos que deben salir del OpenAPI.

## Consecuencias

- Las lecturas no funcionan sin conexión; el trabajo offline llega con Dexie y la cola de operaciones.
- Hasta 30 peticiones a la API por carga de «Mis OT» en el peor caso; el filtro en la web recorre
  también las OT de otros si el usuario es gerente y técnico.
- Revisión en E4: hooks de TanStack Query con URL relativa y mutator con CSRF, filtro `assigned_to=me`
  en la API y orden por `scheduled_date` en servidor.
