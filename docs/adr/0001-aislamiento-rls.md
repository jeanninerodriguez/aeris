# ADR 0001 · Aislamiento multiempresa con RLS

- **Estado:** Aceptada (con pendientes marcados [PENDIENTE])
- **Fecha:** 2026-11-05
- **Sustituye a:** [ADR 0006 (borrador)](0006-rls-borrador.md), del 2026-10-28, cuyo contenido
  absorbe.

## Contexto

Aeris es multiempresa en una sola base de datos PostgreSQL. Un fallo de filtrado en la aplicación no
puede exponer datos de otra empresa (CLAUDE.md §7, regla 1, y §10). Por eso el aislamiento lo
garantiza la propia base de datos con Row-Level Security (RLS), no solo la API.

Se implementó en dos tareas de E0: T05 (migración 0001, roles y políticas) y T06 (sesión con el
tenant del token y tests por HTTP). La migración 0001 solo contiene seis tablas: `tenant`,
`app_user`, `credential`, `audit_log`, `sync_operation` y `rls_probe`, una tabla de prueba. Las
tablas de negocio llegan en su etapa.

## Decisión

**Contexto de empresa por transacción, desde el token.**
- Cada petición abre una transacción y ejecuta `SELECT set_config('app.tenant_id', :t, true)`
  (equivale a `SET LOCAL`) con parámetro enlazado. Está en `get_tenant_session`
  (`apps/api/src/aeris/tenancy.py`).
- El valor sale solo del token verificado (`verify_token_tenant` → `get_tenant_id`), nunca del
  cuerpo, la query ni las cabeceras. Si no es un UUID válido, responde 401 sin abrir transacción.
- Commit explícito: la dependencia no hace commit. Sin commit, o ante una excepción, hace rollback y
  cierra la sesión. Tras un commit, la transacción siguiente de la misma sesión no tiene empresa.

**Fail-closed.**
- `app_tenant_id()` devuelve NULL si el ajuste no existe o está vacío. Las políticas comparan
  `tenant_id = (SELECT app_tenant_id())`: sin contexto no se ve ninguna fila y los INSERT fallan.
  Un valor que no es UUID provoca error, no acceso.

**`ENABLE` + `FORCE ROW LEVEL SECURITY` en las seis tablas**, incluida `tenant`.
- Las políticas llevan `USING` y `WITH CHECK`, y se aplican a `aeris_app` y a `aeris_owner`.
- `audit_log` y `sync_operation` solo tienen políticas de SELECT y de INSERT, y la app solo tiene
  esos dos permisos: son de solo inserción.
- Las políticas van en la propia migración 0001, de modo que nunca existe una tabla sin RLS.

**Roles de base de datos.**
- `aeris_owner`: migraciones y propietario de las tablas.
- `aeris_app`: la API; sin propiedad de tablas ni BYPASSRLS. En `tenant` solo puede leer y actualizar
  `name`, `logo_key` y `auto_approval_enabled`; no inserta empresas.
- `aeris_auth`: NOLOGIN, dueño de `login_lookup`. Solo tiene SELECT de cinco columnas de `app_user`.
- `aeris_dev`: solo provisiona los roles en local.
- Ninguno es superusuario ni BYPASSRLS, y la migración se niega a correr como superusuario. Un
  superusuario se salta RLS incluso con `FORCE`, por eso la API no lo usa.
- `scripts/provision_roles.py` crea los roles (idempotente); las contraseñas salen del entorno.

**Excepción `login_lookup(p_email)`.** El login debe buscar por email sin conocer la empresa; el email
es único en todo Aeris y no distingue mayúsculas.
- Función `SECURITY DEFINER` de `aeris_auth`, con `search_path = pg_catalog, pg_temp` fijo.
- Devuelve cuatro columnas (`id`, `tenant_id`, `password_hash`, `active`).
- `EXECUTE` revocado a PUBLIC y concedido solo a `aeris_app`.
- Una política `auth_lookup` permite a `aeris_auth` leer `app_user` sin contexto.

**Alta de empresa.** Como las políticas también valen para `aeris_owner`, dar de alta una empresa
exige fijar antes `app.tenant_id` con el UUID de la empresa nueva.

## Alternativas consideradas

Constan en el borrador 0006:
- Filtrar por `tenant_id` solo en la aplicación: un olvido expone datos de otra empresa.
- `SET` de sesión en lugar de local: el valor sobrevive en el pool de conexiones y se filtraría entre
  empresas.
- Commit automático al terminar la petición: enmascara errores y confirma escrituras parciales.
- Una base de datos o un esquema por empresa: coste operativo desproporcionado para 3-20 técnicos por
  empresa.

No hay en el repositorio otra comparación; el resto, **no evaluado**.

## Cómo se probó

Ejecución del 2026-11-05 en local (`uv run pytest` sobre los tres archivos, con testcontainers): **42
pruebas pasadas, ninguna omitida**. La recogida completa de la API tiene 56 tests.

- `tests/test_tenant_isolation.py`: **19 tests**, con la conexión como `aeris_app`. Cubren: sin
  contexto o con contexto vacío no se ve ni se inserta nada; un valor no UUID falla cerrado; cada
  empresa ve solo lo suyo y no puede leer, modificar, insertar ni mover filas de otra; `SET LOCAL` no
  se filtra a la transacción siguiente; las tablas de solo inserción niegan UPDATE y DELETE; la
  auditoría solo se inserta para la propia empresa; `login_lookup` (cuatro columnas, sin distinguir
  mayúsculas, no ejecutable por PUBLIC); el rol de la API no es superusuario ni BYPASSRLS; el rol por
  defecto es `aeris_app`; y un superusuario lo ve todo (documenta por qué la API no lo usa).
- `tests/test_tenancy_http.py`: **12 tests** por HTTP. Cubren: cada empresa lista solo lo suyo; un
  `tenant_id` en cuerpo, query o cabecera se ignora; un PATCH sobre fila ajena da 404 y no cambia
  nada; sin token o con valor no UUID da 401 sin abrir transacción; el verificador por defecto
  rechaza todo; peticiones consecutivas de empresas distintas no se filtran, tampoco tras un error
  500; política de commit (rollback sin commit, persistencia con commit explícito); endurecimiento
  de `login_lookup`; y email único global sin distinguir mayúsculas.
- `tests/test_migrations.py`: **11 tests**. Cubren: subida, bajada y subida; ausencia de tablas de
  autenticación y columnas de bloqueo; coincidencia de modelos y columnas; roles sin atributos
  peligrosos; propiedad y marcas RLS; matriz de privilegios; solo inserción; claves foráneas entre
  empresas; y rechazo de la migración como superusuario.
- Commits: `27bdac9` (T05: migración 0001, roles, políticas y tests de aislamiento) y `d166d3e` (T06:
  sesión con el tenant del token y aislamiento por HTTP).
- CI: el flujo `ci.yml` (commit `0f84ae9`, T10) ejecuta los tests de la API con provisión de roles y
  migraciones. Estado confirmado por la fundadora en GitHub: CI #3 en verde el 5/11 (Python 3.14.4,
  49 tests) y CI de `93b7c55` en verde (56 tests).

## Consecuencias

- **Mejora:** el aislamiento no depende de que cada consulta recuerde filtrar; un olvido en la API
  devuelve 0 filas, no datos ajenos. El mismo contexto vale para lectura y escritura (`WITH CHECK`).
- **Se complica:**
  - Todo el trabajo de una petición debe hacerse antes del commit.
  - Las altas de empresa necesitan fijar primero el contexto.
  - Cada endpoint nuevo necesita su test de aislamiento (CLAUDE.md §11).
  - `login_lookup` es la única vía que lee `app_user` sin contexto y exige revisión cuidadosa de
    `search_path` y de los permisos.
- **Límites conocidos:**
  - Solo se han probado seis tablas, una de ellas de prueba (`rls_probe`); las tablas de negocio no
    existen todavía.
  - `checklist_template` será global y sin `tenant_id` (decisión Q2 de `docs/e0-tareas.md`): el rol
    de la app solo tendrá SELECT. No está migrada ni probada.
  - Un superusuario se salta RLS; la protección depende de que la API conecte como `aeris_app`
    (cubierto por un test de configuración).
  - Los tests de aislamiento usan un verificador de token simulado.
  - Sin medir: rendimiento de las políticas con volumen real y restauración de copias con RLS.

## Pendientes

- **[PENDIENTE] E1 · Fallo rápido sin base de datos.** Hoy `GET /health` tiene límite propio
  (`HEALTH_DB_TIMEOUT_S`); es un arreglo solo de `/health`. Falta que cualquier petición falle rápido
  sin BD (resolución del nombre incluida) y revisar los hilos abandonados: la comprobación corre en un
  ejecutor de 4 hilos y un hilo bloqueado en libpq no se puede cancelar. Anotado en
  `apps/api/README.md`.
- **[PENDIENTE] E1 · Verificador de token real.** `verify_token_tenant` responde 401 siempre; los
  tests lo sustituyen con `dependency_overrides`. Falta la emisión y verificación reales del token con
  el claim `tenant_id`.
- **[PENDIENTE] E1 · Login real con `login_lookup`,** límite de intentos y bloqueo (ADR 0004,
  propuesta).
- **[PENDIENTE] E2 · Borrar `rls_probe`.** La propuesta de T05
  (`docs/db/t05-propuesta-0001.md`, §2.6) la fija para la primera migración de E2. Hay que borrarla
  en una migración nueva y mover sus pruebas a tablas de negocio, sin perder cobertura; la migración
  0001 no se edita.
- **[PENDIENTE] Revisión de seguridad al cierre de E0 (T18)** y, en cada etapa, test de aislamiento
  en cada endpoint nuevo. La revisión del 8/11/2026 está hecha; sus hallazgos en
  [`docs/e0-cierre.md`](../e0-cierre.md).
- **[PENDIENTE] E1 · H1 y H10 de la revisión T18** (`docs/e0-cierre.md`, sección 1): H1, primero de
  E1 y en la migración 0002, antes de crear funciones: revocar EXECUTE a PUBLIC por defecto con test;
  H10: privilegios por columna sobre `app_user`.
- **[PENDIENTE] Rendimiento de RLS y copias:** medir con tablas reales y probar una restauración.
- **[RESUELTO 8/11/2026] Numeración de ADR.** El ADR 0005 y la ficha de T15 reservaban «ADR 0006»
  para hosting, pero ese número lo ocupa el borrador sustituido. Decidido: el ADR de hosting será el
  0007 y el 0006 queda como borrador sustituido por este ADR.
