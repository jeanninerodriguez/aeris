# ADR 0006 · Aislamiento multiempresa con RLS (borrador)

- **Estado:** Sustituido por [ADR 0001](0001-aislamiento-rls.md) (antes: borrador de T06)
- **Fecha:** 2026-10-28

> **Aviso (2026-11-05):** este borrador queda como historial. La decisión vigente, con las pruebas
> y los pendientes, está en el [ADR 0001](0001-aislamiento-rls.md). El texto de abajo no se ha
> modificado.
>
> **Actualización (2026-11-10, migraciones 0002 y 0003):** `login_lookup(p_email text)` sigue devolviendo
> las mismas cuatro columnas (`id`, `tenant_id`, `password_hash`, `active`), pero desde la 0002 solo
> devuelve cuentas **activas, con contraseña y no bloqueadas** (`locked_until` nulo o pasado); email
> inexistente, cuenta inactiva, invitada o bloqueada dan cero filas. `aeris_auth` es ahora dueño también
> de `record_login_failure`, `reset_login_counter`, `create_session`, `resolve_session` y
> `revoke_session` (todas `SECURITY DEFINER`, con `search_path` fijo y `EXECUTE` solo para `aeris_app`);
> `create_session` limita `expires_at` a (now, now + 24 h] desde la 0003. Detalle de firmas y permisos
> en `docs/db/er.md` §6.

## Contexto

Aeris es multiempresa en una sola base de datos. Un fallo de filtrado en la aplicación no puede
exponer datos de otra empresa. Fuentes: `CLAUDE.md` §7.1 y §10, migración 0001 (T05), T06.

## Decisión

- **Contexto por transacción desde el token.** Cada petición abre una transacción y ejecuta
  `SELECT set_config('app.tenant_id', :t, true)` (equivale a `SET LOCAL`) con parámetro enlazado.
  El valor sale solo del token verificado (`aeris.tenancy.get_tenant_id`), nunca del cuerpo, la
  query ni las cabeceras. Si no es un UUID válido, 401 sin abrir transacción.
- **Fail-closed.** `app_tenant_id()` devuelve NULL si el ajuste no existe o está vacío, y las
  políticas comparan `tenant_id = (SELECT app_tenant_id())`: sin contexto, 0 filas y los INSERT
  fallan. Un valor no UUID provoca error, no acceso.
- **`ENABLE` + `FORCE ROW LEVEL SECURITY`** en todas las tablas, incluida `tenant`; las políticas
  cubren `USING` y `WITH CHECK`. `audit_log` y `sync_operation` solo tienen políticas de SELECT e
  INSERT.
- **Roles.** `aeris_owner` (migraciones, propietario, sin BYPASSRLS), `aeris_app` (API, sin
  propiedad de tablas ni BYPASSRLS) y `aeris_auth` (NOLOGIN, dueño de `login_lookup`).
  `aeris_dev` solo provisiona en local. Un superusuario se salta RLS, por eso la API no lo usa.
- **Excepción `login_lookup`.** El login debe buscar por email sin conocer la empresa (email único
  global, sin distinguir mayúsculas). Función `SECURITY DEFINER` de `aeris_auth`, con
  `search_path = pg_catalog, pg_temp` fijo, columnas acotadas (id, tenant_id, password_hash,
  active), `EXECUTE` revocado a PUBLIC y concedido solo a `aeris_app`.
- **Política de commit explícito.** `get_tenant_session` no hace commit: lo hace el endpoint o
  servicio. Sin commit, o ante una excepción, se hace rollback y se cierra la sesión. Tras un
  commit, la siguiente transacción de la sesión no tiene tenant (fail-closed).

## Alternativas descartadas

- Filtrar por `tenant_id` solo en la aplicación: un olvido expone datos de otra empresa.
- `SET` de sesión (no local): el valor sobrevive en el pool de conexiones y se filtraría entre
  empresas.
- Commit automático al terminar la petición: enmascara errores y confirma escrituras parciales.
- Una base de datos o esquema por empresa: coste operativo desproporcionado para 3-20 técnicos
  por empresa.

## Consecuencias

- Mejora: el aislamiento lo garantiza la base de datos; los tests por HTTP
  (`tests/test_tenancy_http.py`) y a nivel de BD (`tests/test_tenant_isolation.py`) lo verifican,
  incluido el reuso de conexión tras un error 500.
- Se complica: el trabajo de una petición debe completarse antes del commit; las altas de empresa
  requieren fijar antes `app.tenant_id` con el UUID nuevo.
- **Pendiente en E1:** emisión y verificación reales del token (claim `tenant_id`). Hoy el
  verificador por defecto responde 401 y los tests lo sustituyen con un token simulado.
  Pendiente también: login real con `login_lookup`, límite de intentos y revisión de seguridad
  (T18).
