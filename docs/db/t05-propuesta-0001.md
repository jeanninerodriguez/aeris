# Aeris · T05: propuesta de la migración 0001, roles y RLS

Versión 0.1 · 27/10/2026 · Autor: db-security (propuesta), recogida por la sesión principal.

Estado: **APROBADA el 27/10/2026 con las decisiones del apartado 9.** Implementada en la fase 2
(`apps/api/migrations/versions/0001_initial.py`). El texto de abajo se conserva como se propuso; la tabla
`user` se llama **`app_user`** en la implementación (léase así donde diga `user`).
Texto original del estado: «PROPUESTA, pendiente del OK de la fundadora. No existe migración ni se ha tocado
la base de datos.» Fuentes: `CLAUDE.md` (§7, §10, §11), `docs/e0-tareas.md` (Q2, Q3, T05, T06),
`docs/db/er.md` y `docs/db/decisiones-modelo.md` (con P02, P07 y P28 cerradas el 27/10/2026).

## 1. Criterios aplicados a todas las tablas

- `id uuid` clave primaria, con `DEFAULT gen_random_uuid()`.
- `created_at` y `updated_at`, `timestamptz NOT NULL DEFAULT now()`.
- Las tablas de empresa llevan `tenant_id uuid NOT NULL`. En `tenant`, la columna `id` hace de
  identificador de empresa (P04).
- P05: `UNIQUE (tenant_id, id)` en las tablas a las que apuntan otras, y claves foráneas compuestas
  `(tenant_id, x_id) → x(tenant_id, id)`.
- P06: `text` con `CHECK`, sin tipos ENUM de PostgreSQL.
- P07 (cerrada): las tablas de solo inserción mantienen las 4 columnas, con `updated_at = created_at`.
- Todas las claves foráneas son `ON DELETE RESTRICT`.
- P02 (cerrada): no entran `auth_session`, `auth_token`, `failed_login_count` ni `locked_until`; llegan en E1.

## 2. Tablas de la migración 0001 (6)

### 2.1 `tenant` (sin `tenant_id`)

- Columnas:
  - `name` text NOT NULL, con CHECK `btrim(name) <> ''`.
  - `tax_id` text NOT NULL.
  - `logo_key` text, anulable.
  - `auto_approval_enabled` boolean NOT NULL DEFAULT false.
- Restricciones: `tax_id` único.
- Índices: el de la clave primaria y el de `tax_id`.
- Trigger: `set_updated_at()`.

### 2.2 `user`

- Columnas:
  - `tenant_id` uuid NOT NULL, clave foránea a `tenant(id)`.
  - `name` text NOT NULL, no vacío.
  - `email` text NOT NULL, no vacío.
  - `password_hash` text, anulable (un usuario invitado aún no tiene contraseña).
  - `active` boolean NOT NULL DEFAULT true.
  - `roles` text[] NOT NULL.
  - `language` text NOT NULL, CHECK `es` o `en`.
  - `pressure_unit` text NOT NULL, CHECK `bar` o `psi`.
- Restricciones:
  - CHECK de `roles`: al menos un valor, todos dentro de `admin`, `manager`, `technician`, y sin
    repetidos. Para «sin repetidos» hace falta una función auxiliar `IMMUTABLE` en la migración, porque
    un CHECK no admite subconsultas. El `downgrade` la borra.
  - Sin `DEFAULT` en `language` ni en `pressure_unit` (ver punto abierto 1).
- Índices:
  - Único sobre `lower(email)`, sin `tenant_id` (P10: un email pertenece a una sola empresa).
  - `UNIQUE (tenant_id, id)`, necesario para las claves compuestas.
  - `(tenant_id, active)`.
- Trigger: `set_updated_at()`.
- El nombre `user` es palabra reservada y exige comillas en SQL (ver punto abierto 5).

### 2.3 `credential`

- Columnas:
  - `tenant_id` uuid NOT NULL.
  - `user_id` uuid NOT NULL, clave foránea compuesta `(tenant_id, user_id) → user(tenant_id, id)`.
  - `type` text NOT NULL, CHECK `gas` o `rite`.
  - `number` text NOT NULL.
  - `category` text, anulable, CHECK `any_load` o `under_3kg`.
  - `expires_on` date, anulable.
- Restricciones:
  - `category` obligatoria si `type = 'gas'` y nula si `type = 'rite'`.
  - `UNIQUE (tenant_id, user_id, type)` (ver punto abierto 2).
- Índices: el anterior y `(tenant_id, expires_on)`.
- Trigger: `set_updated_at()`.

### 2.4 `audit_log` (solo inserción)

- Columnas:
  - `tenant_id` uuid NOT NULL, clave foránea a `tenant(id)`.
  - `user_id` uuid, anulable (acciones del sistema), clave foránea compuesta a `user`. Con MATCH SIMPLE,
    si es nulo no se valida.
  - `timestamp_utc` timestamptz NOT NULL DEFAULT now().
  - `entity` text NOT NULL, no vacío.
  - `entity_id` uuid NOT NULL, sin clave foránea (puede apuntar a cualquier tabla).
  - `action_type` text NOT NULL, no vacío. La lista cerrada se define en E1.
  - `delta_payload` jsonb NOT NULL, CHECK `jsonb_typeof(delta_payload) = 'object'`.
- Índices:
  - `(tenant_id, entity, entity_id, timestamp_utc)`.
  - `(tenant_id, timestamp_utc)`.
- Sin trigger de `updated_at`: aquí `updated_at = created_at` para siempre.

### 2.5 `sync_operation` (solo inserción)

- Columnas:
  - `tenant_id` uuid NOT NULL.
  - `op_id` uuid NOT NULL, el UUID generado en el dispositivo.
  - `user_id` uuid NOT NULL, clave foránea compuesta a `user`.
  - `device_id` text NOT NULL, no vacío.
  - `received_at` timestamptz NOT NULL DEFAULT now().
  - `result` text NOT NULL, CHECK `applied`, `duplicate` o `rejected`.
  - `error_code` text, anulable.
- Restricciones:
  - `UNIQUE (tenant_id, op_id)`, que da la idempotencia.
  - CHECK `result <> 'rejected' OR error_code IS NOT NULL`.
- Índices: el único anterior y `(tenant_id, user_id, received_at)`.
- Sin trigger de `updated_at`.

### 2.6 `rls_probe` (tabla de prueba)

- Columnas: `tenant_id` uuid NOT NULL, clave foránea a `tenant(id)`, y `note` text.
- Sirve para probar RLS antes de que existan tablas de negocio reales.
- Se propone borrarla en la primera migración de E2.
- Trigger: `set_updated_at()`.

### 2.7 Funciones y triggers de la migración

- `set_updated_at()`, con `search_path` fijo, aplicada a `tenant`, `user`, `credential` y `rls_probe`.
- Función auxiliar `IMMUTABLE` para el CHECK de `roles` sin repetidos.
- `app_tenant_id()`, `STABLE`: devuelve `NULLIF(current_setting('app.tenant_id', true), '')::uuid`. Sin
  valor fijado devuelve NULL.
- `login_lookup(p_email text)`, descrita en el apartado 3.

## 3. Roles y permisos

### 3.1 Roles

- `aeris_dev`: ya existe. Es superusuario porque es el `POSTGRES_USER` de arranque de la imagen de
  Docker. Se usa solo para ejecutar el script que provisiona los roles. La API deja de usarlo.
- `aeris_owner`: LOGIN, NOSUPERUSER, NOBYPASSRLS, NOCREATEDB, NOCREATEROLE. Propietario del esquema
  `public` y de todas las tablas, funciones y triggers. Lo usa Alembic.
- `aeris_app`: LOGIN, NOSUPERUSER, NOBYPASSRLS, NOCREATEDB, NOCREATEROLE. Lo usa la API. No es
  propietario de nada.
- `aeris_auth`: NOLOGIN, NOBYPASSRLS. Propietario de la función de login.

### 3.2 Permisos

- Esquema `public`:
  - `REVOKE ALL FROM PUBLIC`.
  - `GRANT USAGE` a `aeris_app` y a `aeris_auth`.
  - Sin privilegios por defecto: cada migración concede de forma explícita.
- `tenant`, para `aeris_app`:
  - `SELECT`.
  - `UPDATE` solo de las columnas `name`, `logo_key` y `auto_approval_enabled`.
  - Sin `INSERT` ni `DELETE`. El alta de empresas la hace `aeris_owner` desde un script interno
    (Definición §9.1).
- `user` y `credential`, para `aeris_app`: `SELECT`, `INSERT` y `UPDATE`. Sin `DELETE`. La protección de
  las columnas de `user` que no deben cambiarse se diseña en E1.
- `audit_log` y `sync_operation`, para `aeris_app`:
  - Solo `SELECT` e `INSERT`.
  - Se revocan `UPDATE`, `DELETE` y `TRUNCATE`, y los tests lo comprueban con `has_table_privilege`.
- `rls_probe`, para `aeris_app`: `SELECT`, `INSERT` y `UPDATE`.

### 3.3 Función de login (P10)

- `login_lookup(p_email text)`, `SECURITY DEFINER`, con `SET search_path = pg_catalog, pg_temp`.
- Compara `lower(email) = lower(p_email)` y devuelve solo `id`, `tenant_id`, `password_hash` y `active`.
  Sin `failed_login_count` ni `locked_until`, que llegan en E1.
- Propietario: `aeris_auth`, con `GRANT SELECT (id, tenant_id, email, password_hash, active) ON "user"`
  a nivel de columna.
- Una política `FOR SELECT TO aeris_auth USING (true)` le permite leer `user` sin el contexto de empresa.
- `REVOKE EXECUTE FROM PUBLIC` y `GRANT EXECUTE TO aeris_app`.
- Ni `aeris_app` ni `aeris_auth` tienen `SELECT` libre sobre `user`.
- Para fijar el propietario, `aeris_owner` necesita ser miembro de `aeris_auth` (en PostgreSQL 17,
  `WITH SET TRUE, INHERIT FALSE`).
- Las respuestas de login no deben revelar si el email existe.

### 3.4 Creación de los roles

- Script `apps/api/scripts/provision_roles.py`, con `psycopg` (ya instalado), idempotente, ejecutado
  como `aeris_dev`.
- Lee variables de entorno, sin secretos en el repositorio. Variables nuevas en `.env.example`, con
  valores ficticios: `AERIS_OWNER_USER`, `AERIS_OWNER_PASSWORD`, `AERIS_APP_USER` y `AERIS_APP_PASSWORD`.
- Ejecuta `ALTER SCHEMA public OWNER TO aeris_owner`.
- La migración 0001 comprueba que los roles existen y falla con un mensaje claro si no.
- Los tests reutilizan este script contra el contenedor de testcontainers, con contraseñas aleatorias.
- Hay que ejecutarlo una vez, y de nuevo tras cada `docker compose down -v`.

### 3.5 Efecto en la API y en los tests actuales

- `config.py` y `db.py` pasan a conectar con `aeris_app`. `alembic.ini` y `env.py` usan `aeris_owner`.
- `POSTGRES_*` queda solo como credencial de arranque del contenedor.
- `/api/v1/health` y `test_health.py` siguen funcionando, porque `SELECT 1` no necesita permisos de tabla.
- El flujo se documenta en `infra/README.md`.

## 4. Políticas RLS

- `ENABLE ROW LEVEL SECURITY` y `FORCE ROW LEVEL SECURITY` en las 6 tablas.
- `tenant`: `FOR ALL TO aeris_app`, con `USING (id = (SELECT app_tenant_id()))` y el mismo `WITH CHECK`.
- `user`, `credential` y `rls_probe`: `FOR ALL`, con `USING` y `WITH CHECK (tenant_id = (SELECT app_tenant_id()))`.
- `audit_log` y `sync_operation`:
  - Una política `SELECT` y otra `INSERT` (esta con `WITH CHECK`).
  - Sin política de `UPDATE` ni `DELETE`, que queda denegado además de por los permisos.
- Sin `app.tenant_id` fijado: 0 filas y los `INSERT` fallan.
- Un valor que no sea UUID da error, que también es fail-closed.
- `aeris_owner` no tiene `BYPASSRLS`. Para dar de alta una empresa fija primero `app.tenant_id` con el
  UUID de la empresa nueva, de modo que pase el `WITH CHECK`. No hay política «para todos» del propietario.
- La API hará `SET LOCAL app.tenant_id` al inicio de cada transacción con el valor del token, nunca con
  un dato del cliente (`CLAUDE.md` §7.1). Esa dependencia de FastAPI es de T06 (ver punto abierto 4).

## 5. Plan de tests

Con pytest y testcontainers, con la misma imagen `postgres:17.6-alpine`. Los tests no tocan la base de
datos de desarrollo.

- `tests/test_migrations.py`:
  - `upgrade head`, `downgrade base` y `upgrade head` otra vez sobre una base de datos vacía.
  - La lista de tablas es exactamente la esperada y no hay columnas ni tablas `auth_*`.
  - Propietario `aeris_owner`; atributos de rol sin superusuario ni bypass.
  - Matriz de privilegios con `has_table_privilege`.
  - `UPDATE`, `DELETE` y `TRUNCATE` sobre `audit_log` y `sync_operation` fallan con
    `InsufficientPrivilege`.
  - Los CHECK y las claves foráneas compuestas rechazan datos cruzados entre empresas.
- `tests/test_tenant_isolation.py`, con dos empresas conectadas como `aeris_app`:
  - A solo ve lo suyo y no lee ni modifica filas de B (0 filas afectadas).
  - Insertar con el `tenant_id` de B falla, y también mover una fila a B con `UPDATE`.
  - Sin `app.tenant_id`, o con cadena vacía: 0 filas y los `INSERT` fallan.
  - `SET LOCAL` no se filtra a la siguiente transacción de la misma conexión del pool.
  - `aeris_app` no puede hacer `INSERT` en `tenant` ni cambiar `tax_id`.
  - `login_lookup` devuelve solo 4 columnas, no distingue mayúsculas, devuelve 0 filas con un email
    desconocido y no es ejecutable por PUBLIC.
  - Un `SELECT` directo a `user` sin contexto devuelve 0 filas.
  - Guarda de seguridad: el rol configurado de la API no es superusuario ni `BYPASSRLS`.
  - Un test que muestra que el superusuario sí ve todo, para dejar documentado por qué la API no puede
    usar `aeris_dev`.
- Dependencias nuevas (ninguna instalada todavía):
  - `alembic`, dependencia normal porque se ejecuta al desplegar.
  - `testcontainers[postgresql]`, dependencia de desarrollo.
  - Ambas figuran en el stack de `CLAUDE.md` §4.
  - Los tests necesitan acceso al socket de Docker, que ya funciona. Descargan además la imagen
    auxiliar Ryuk (`testcontainers/ryuk`).

## 6. Riesgos y discrepancias

- **Crítico:** `aeris_dev` es superusuario y un superusuario se salta RLS incluso con `FORCE`. Mientras
  la API conecte con `aeris_dev`, RLS no protege nada. T04 y `infra/README.md` lo llaman «propietario».
  T05 tiene que cambiar la conexión de la API a `aeris_app`.
- `test_health.py` se salta si no hay base de datos. Si falta el rol `aeris_app`, también se saltará sin
  avisar. Propuesta: no cambiarlo ahora, o añadir un aviso.
- Alta de empresas: con `FORCE` y sin bypass, el alta usa `app.tenant_id` = UUID de la empresa nueva. El
  script de alta interna de E1 tendrá que respetarlo.
- Purga y anonimización: las excepciones RGPD (P31) y de retención (P34) necesitarán un rol o una
  función de mantenimiento aparte. Aún no se diseña.
- Producción: en un PostgreSQL gestionado (T15) quizá no haya superusuario real y el script de
  provisión tendrá que adaptarse. Queda anotado para el ADR de RLS (T17).
- Permisos de `tenant`: `er.md` §3 dice «SELECT y UPDATE de su fila». Limitar el `UPDATE` a tres columnas
  es una restricción adicional de db-security. Se aplicará salvo que la fundadora diga lo contrario.

## 7. Puntos abiertos (necesitan decisión de la fundadora)

### 7.1 P11: idioma y unidad de presión por defecto

- **Pregunta:** ¿qué valores por defecto tienen `language` y `pressure_unit` al crear un usuario? El ER
  propone `es` y `bar`, pero `decisiones-modelo.md` (P11) dice «falta fuente».
- **Opciones:**
  - (a) Sin `DEFAULT` en la base de datos; la aplicación los fija al crear el usuario.
  - (b) `DEFAULT 'es'` y `DEFAULT 'bar'` en la base de datos.
- **Recomendación:** (a). Evita fijar en el esquema un valor sin fuente y se puede cambiar sin migración.
  Es lo que la propuesta hace hasta que respondas.

### 7.2 P12: credenciales

- **Pregunta:** ¿una sola credencial por tipo y usuario? ¿El carné RITE caduca?
- **Opciones:**
  - (a) `UNIQUE (tenant_id, user_id, type)` y `expires_on` anulable. Las correcciones del Administrador
    van a auditoría, no a una tabla de historial.
  - (b) Varias credenciales por tipo y usuario, con historial.
  - (c) `expires_on` obligatoria.
- **Recomendación:** (a). Coincide con la Definición (una credencial por tipo) y el RITE queda abierto
  si no caduca. Es reversible con una migración posterior.

### 7.3 Trigger contra UPDATE y DELETE en `audit_log` y `sync_operation`

- **Pregunta:** además de quitar los permisos a `aeris_app`, ¿se añade un trigger que rechace `UPDATE`
  y `DELETE` en estas tablas?
- **Opciones:**
  - (a) Solo permisos y RLS, sin trigger.
  - (b) Permisos, RLS y trigger.
- **Recomendación:** (a). `CLAUDE.md` §7.5 solo pide quitar el permiso a la app. Un trigger complicaría
  la anonimización RGPD (P31) y la purga de `sync_operation` (P34), que son excepciones futuras. Se
  puede añadir en una migración posterior si lo quieres.

### 7.4 Reparto entre T05 y T06

- **Pregunta:** `docs/e0-tareas.md` pone las políticas RLS en T06, pero el encargo de T05 las incluye.
  ¿Dónde van?
- **Opciones:**
  - (a) Las políticas RLS van en la 0001 (T05). T06 se queda con la dependencia de FastAPI que hace
    `SET LOCAL` desde el token, el test a nivel HTTP («un `tenant_id` en el cuerpo se ignora») y la nota
    para el ADR de RLS.
  - (b) La 0001 crea las tablas sin RLS y T06 añade las políticas en otra migración.
- **Recomendación:** (a). Así nunca existen tablas sin RLS. Habría que actualizar `docs/e0-tareas.md`
  para reflejar el nuevo reparto.

### 7.5 Nombre de la tabla `user`

- **Pregunta:** `user` es palabra reservada de PostgreSQL y exige comillas en SQL. ¿Se mantiene o se
  renombra a `users`?
- **Opciones:**
  - (a) Mantener `user`, como en el ER y en la Definición. SQLAlchemy pone las comillas solo.
  - (b) Renombrar a `users`, que evita las comillas en SQL escrito a mano. Habría que cambiar el ER y la
    documentación.
- **Recomendación:** (a). Coherencia con la documentación, y la 0001 es la última oportunidad barata de
  cambiarlo, pero el coste de las comillas es bajo.

## 8. Siguiente paso

Con tu OK (o con los cambios que indiques en los cinco puntos), db-security pasa a la fase 2: crear el
script de roles, la migración 0001, los modelos base y los tests. Sin sudo, sin `docker compose down -v`,
sin tocar nada fuera de `~/aeris` y sin commit.

## 9. Decisiones de la fundadora (27/10/2026): CERRADAS

| Punto | Decisión |
|---|---|
| P11 (7.1) | Opción (a): sin `DEFAULT` en BD para `language` ni `pressure_unit`; la app fija `es` / `bar`. |
| P12 (7.2) | Opción (a): `UNIQUE (tenant_id, user_id, type)` y `expires_on` anulable. |
| Trigger (7.3) | Opción (a): solo permisos y RLS en `audit_log` y `sync_operation`. El trigger de `wo_signature` se decide en E6. |
| Reparto (7.4) | Opción (a): las políticas RLS van en la 0001 (T05). T06 conserva la dependencia FastAPI con `SET LOCAL`, el test por HTTP y la nota del ADR. |
| Nombre (7.5) | `user` pasa a `app_user`. Las columnas FK se mantienen como `user_id` (motivo en `decisiones-modelo.md`, «Cierres de T05»). |
| Roles | `aeris_dev` solo provisiona roles; Alembic usa `aeris_owner`; la API usa `aeris_app`. Ninguno es superusuario ni BYPASSRLS. Interpretación de «aeris_dev solo para migraciones» pendiente de confirmar. |

Ajustes de implementación respecto al texto: las políticas RLS de `tenant`, `app_user`, `credential`,
`rls_probe`, `audit_log` y `sync_operation` se aplican a `aeris_app` y `aeris_owner` (así el propietario
puede dar de alta una empresa fijando `app.tenant_id`); `login_lookup` se crea ejecutando `SET ROLE
aeris_auth` en la migración (con `CREATE` temporal en el esquema), en lugar de `ALTER ... OWNER`, para no depender de
la herencia del rol (`INHERIT FALSE`) ni al crearla ni al borrarla en el `downgrade`.
