# Aeris · E1 dividida en tareas

Versión 0.2 · 10/11/2026 · Fuentes: `CLAUDE.md` v1.2, `docs/plan-desarrollo.md` (sección 3, E1, y
sección 5), Definición del Aplicativo v1.4 (secciones 6, 7, 8, 9 y 12), Documento Maestro v1.6
(sección 7, credenciales), `docs/adr/0004-autenticacion.md`, `docs/adr/0001-aislamiento-rls.md`,
`docs/e0-cierre.md` (H2, H10), `docs/db/er.md` (§7), `docs/db/decisiones-modelo.md` (P10, P31,
P34), `apps/api/migrations/versions/0001_initial.py` y `apps/api/README.md`. Formato tomado de
`docs/e0-tareas.md`.

Estado: **borrador a confirmar por la fundadora.** Todavía no hay código de E1. Las horas por
tarea **no se estiman aquí**: el plan fija ~27 h de tiempo tuyo para E1 (10/11 – 24/11) y las
estimaciones por tarea se acuerdan al confirmar este documento.

> **Nota sobre el ADR 0004.** El ADR 0004 (autenticación) **sigue en «Propuesta»** y este documento
> no lo cambia ni lo edita. No se escribe código de auth (T07 a T13) hasta que la fundadora confirme
> los puntos [PARA CONFIRMAR EN E1] de la sección 3. Cuando los confirme, el ADR se actualiza en
> una tarea aparte (T25); no antes.

**Registro de cambios v0.1 → v0.2 (10/11/2026)**

- Aplicada la revisión de db-security: T04 ampliada (nueve funciones, tablas, índices, columnas);
  T05 reducida (la 0001 ya tiene lo que se creía pendiente); tarea nueva T26 (alta de empresa en
  BD); tokens solo como hash también en tareas en segundo plano; auditoría con lista blanca;
  RGPD (P31 y P34) y duda nueva D12; dependencias y criterios corregidos.
- Decisiones de la fundadora del 10/11/2026: `/health` (D1) se reescribe en T02; sesión diaria
  manda sobre la Definición (C1); menú «Personas» (C2); logo A horizontal (D10); Mailpit en local
  hasta antes de E8 (D11); T18 sigue bloqueada (ver nota en T18).
- Dos propuestas de diseño nuevas, **pendientes de confirmación** (sección 4): UPDATE por columnas
  sobre `app_user` y tabla global de límite por IP.
- Numeración de los puntos del ADR: ahora solo P1 a P8, con su equivalencia (sección 3).

## 1. Tareas

Convenciones válidas para todas las tareas que añaden endpoints:

- Un **test de aislamiento entre empresas** por endpoint nuevo (usuario de la empresa A contra datos
  de la B; un `tenant_id` enviado por el cliente se ignora).
- **Auditoría** de lo que modifican (`audit_log`, solo inserción; ver lista blanca en T06) y logs
  con `request_id` y `tenant_id`, sin contraseñas, tokens ni datos personales innecesarios.
- Textos visibles y emails **solo en catálogos** es / en (nada escrito en el código).
- Endpoint documentado en el OpenAPI y **`pnpm api-client` regenerado**, sin diferencias en CI.
- Ninguna dependencia se añade sin proponerla antes: ver T03.
- **Tokens (invitación, recuperación, refresco) solo como hash en BD.** El valor en claro no se
  persiste en ninguna tabla ni log, tampoco en una tabla de trabajos ni en `BackgroundTasks` (el
  trabajo guarda solo `auth_token.id` o el valor va en memoria), con test (T12).
- Los commits los hace la fundadora; cada tarea termina proponiendo mensaje y archivos.

### 1.1 Resumen

| ID | Título | Agente | Depende de | Tests 1.º |
|---|---|---|---|---|
| T01 | Confirmar los puntos del ADR 0004 | fundadora | este documento | no |
| T02 | Fallo rápido y controlado sin BD en toda la API | backend-dev | nada | sí |
| T03 | Propuesta de dependencias de auth | backend-dev | T01 (P1, P3) | no |
| T04 | Migración de auth: tablas, funciones, permisos | db-security | T01 (P2, P5, P6) | sí |
| T05 | Verificar modelo existente y última sync (reducida) | db-security | T01 (D6) | sí |
| T06 | Auditoría operativa con lista blanca | backend-dev | T04 | sí |
| T07 | Hash de contraseñas (Argon2id) | backend-dev | T03 | sí |
| T08 | Token de acceso y verificador real | backend-dev | T03, T04 | sí |
| T09 | Login, bloqueo e intentos | backend-dev | T04, T06, T07, T08 | sí |
| T10 | Refresco, sesión diaria y cierre de sesión | backend-dev | T04, T08, P2 | sí |
| T11 | CSRF de doble envío | backend-dev | T08 | sí |
| T12 | Invitación y recuperación de contraseña | backend-dev | T04, T06, T07 | sí |
| T13 | Desbloqueo por el administrador | backend-dev | T06, T09, T10, T12 | sí |
| T14 | Alta interna de empresa (API/script) | backend-dev | T04, T06, T07, T12, T26 | sí |
| T15 | Permisos por rol y matriz parametrizada | backend-dev | T08 | sí |
| T16 | API de usuarios y desactivación | backend-dev | T05, T06, T10, T15 | sí |
| T17 | API de empresa y aprobación automática | backend-dev | T06, T15 | sí |
| T18 | Credenciales del técnico (**BLOQUEADA**) | backend-dev | T06, T15, bloqueo | sí |
| T19 | Contrato OpenAPI y cliente generado | backend-dev | T09–T18 | no |
| T20 | Web: cómo llama el navegador a la API | frontend-dev | T01 (P4), T19 | sí |
| T21 | Web: login, recuperación y aceptar invitación | frontend-dev | T20 | sí |
| T22 | Web: «Personas», credenciales y ajustes | frontend-dev | T16, T17, T20 | sí |
| T23 | Web: guardas de ruta por rol y responsive | frontend-dev | T21, T22 | sí |
| T24 | Revisión de seguridad y RGPD básica de E1 | db-security | T02–T23, T26 | no |
| T25 | Cierre: demo, ADR, etiqueta | fundadora + equipo | T24 | no |
| T26 | Alta de empresa y primer Administrador (BD) | db-security | T04 | sí |

(T26 se añadió en la v0.2 y por eso va al final de la tabla; se ejecuta justo después de T04.)

### 1.2 Detalle

**T01 · Confirmar los puntos del ADR 0004** · fundadora (con apoyo de db-security y backend-dev)
- Qué: decidir los ocho puntos de la sección 3 (P1 a P8) y las dos propuestas de diseño de la
  sección 4 (PD1, PD2). **P2, P5 y P6 deben estar confirmados antes de T04**; P1 y P3 antes de T03;
  P4 antes de T20.
- Dependencias: este documento confirmado.
- Tests primero: no. Es una decisión, no código.
- Terminado cuando: cada punto tiene respuesta escrita por la fundadora.

**T02 · Fallo rápido y controlado sin base de datos en toda la API** · backend-dev
- Decisión de la fundadora (10/11/2026, D1): el arreglo es general. Cualquier petición que necesite
  la BD debe fallar rápido y de forma controlada (503 genérico, sin trazas ni detalles) cuando no
  hay BD, con **límites de conexión y de pool en el motor**, no solo en `/health`.
- Qué: hoy el motor (`apps/api/src/aeris/db.py`) solo fija `connect_timeout` y `pool_pre_ping`; no
  hay `pool_timeout` ni tamaño de pool configurables, y `connect_timeout` de psycopg no cubre el DNS
  (README de la API). Configurar por variables de entorno los límites de conexión y de pool, y un
  manejador de errores que convierta fallos de conexión, de pool agotado y de espera en 503. Revisar
  los hilos abandonados del ejecutor propio de `/health` (4 hilos; uno bloqueado en libpq no se
  puede cancelar). Cómo cubrir la resolución del nombre queda para el diseño de la tarea (se propone
  antes de implementar); no está decidido.
- Dependencias: ninguna (se puede hacer ya).
- Tests primero: **sí.** Robustez y seguridad (no colgarse, no filtrar detalles); se simula con un
  host inexistente o una BD que no contesta.
- Terminado cuando: con la BD parada o el host sin resolver, una ruta con sesión de empresa
  responde 503 genérico antes del límite configurado; con el pool agotado también; `/health` sigue
  igual; no se acumulan hilos tras N peticiones fallidas (test); `ruff`, `mypy` y `pytest` en verde;
  `apps/api/README.md` y el pendiente del ADR 0001 actualizados.

**T03 · Propuesta de dependencias de auth** · backend-dev
- Qué: redactar la propuesta (no instalar). **Propuesta pendiente de aprobación:** una librería JWT
  (si se confirma P1 opción (a)) y una de Argon2id, por ejemplo `argon2-cffi` (P3), cada una con
  justificación, alternativa de no añadirla, licencia y mantenimiento. Cualquier otra que surja
  (p. ej. limitador de peticiones) se anota aquí, no se instala.
- Dependencias: T01 (P1, P3).
- Tests primero: no. Es un texto de propuesta; no hay lógica.
- Terminado cuando: la fundadora aprueba o rechaza cada dependencia por escrito; solo entonces se
  tocan `pyproject.toml` y `uv.lock`.

**T04 · Migración de auth: tablas, funciones y permisos** · db-security
- Qué: migración nueva (la 0001 no se edita). Se ha verificado contra la 0001: `app_user` no tiene
  aún columnas de bloqueo ni de contraseña provisional; `login_lookup` devuelve cuatro columnas;
  `aeris_auth` solo tiene SELECT de cinco columnas y una política `auth_lookup` de solo SELECT; no
  existen `auth_session` ni `auth_token`.
  - **Columnas nuevas en `app_user`:** `failed_login_count`, `locked_until`,
    `must_change_password boolean NOT NULL DEFAULT false` y `password_expires_at timestamptz` (solo
    para la contraseña provisional).
  - **Tablas `auth_session` y `auth_token`** (`er.md` §7 las prevé como propuesta): `ENABLE` y
    `FORCE` RLS, política `tenant_isolation`, `REVOKE ALL FROM PUBLIC`, FK compuesta
    `(tenant_id, user_id) → app_user(tenant_id, id)`, `replaced_by` con FK compuesta, `CHECK
    (expires_at > created_at)`, y **sin SELECT de `token_hash` para `aeris_app`**. Nota: `er.md`
    §7 solo dice «`user_id` FK»; la FK compuesta y el CHECK son ampliaciones de esta revisión y
    `er.md` debe actualizarse.
  - **Índices:** `UNIQUE(token_hash)` en ambas; en `auth_session`: `(tenant_id, user_id)`,
    `(family_id)` y `(expires_at)`; en `auth_token`: parcial `(tenant_id, user_id, purpose) WHERE
    used_at IS NULL` y `(expires_at)`.
  - **Funciones `SECURITY DEFINER`**, propiedad de `aeris_auth`, con `SET search_path = pg_catalog,
    pg_temp`, `EXECUTE` revocado a PUBLIC y concedido solo a `aeris_app`, y cada una devuelve el
    **conjunto mínimo de columnas**: (1) `login_lookup` ampliada con campos de bloqueo y de
    contraseña provisional; (2) registro de fallo de login (contador, `locked_until`, auditoría del
    bloqueo) que **persiste aunque la transacción haga rollback**; (3) contador a cero tras login
    correcto; (4) consulta y rotación del refresco por hash, con revocación de familia ante
    reutilización, también persistente; (5) consumo atómico del token de invitación o recuperación
    (`used_at`, `password_hash`, revocar todas las sesiones del usuario); (6) asignación de
    contraseña provisional por el administrador, comprobando que el objetivo es de
    `app_tenant_id()`; (7) cambio de la propia contraseña, incluido el obligatorio; (8) purga de
    caducados de `auth_session` y `auth_token`; (9) alta de empresa, que se desarrolla en **T26**.
  - **Permisos de `aeris_auth` (hallazgo de la verificación):** hoy no puede actualizar `app_user`
    ni insertar en `audit_log`, y las políticas de la 0001 son de SELECT para ella. Las funciones
    (2) a (7) necesitan `GRANT SELECT, UPDATE` por columnas, `INSERT` en `audit_log`/tablas nuevas
    y las políticas correspondientes, siempre acotadas; el diseño exacto lo propone db-security.
  - **`REVOKE TEMP ON DATABASE ... FROM PUBLIC`** (H10; verificado: no está ni en la 0001 ni en
    `provision_roles.py`, que solo hace `REVOKE CONNECT`). El nombre de la BD se toma del entorno,
    como hace ya `provision_roles.py`.
  - **H10:** ver propuesta PD1 (sección 4), pendiente de confirmación.
  - Actualiza `docs/db/er.md` y `docs/db/decisiones-modelo.md` (P10 ya cita
    `failed_login_count` y `locked_until`).
- Dependencias: T01 con **P2, P5 y P6 confirmados**.
- Tests primero: **sí.** Seguridad y aislamiento. Tests de aislamiento propuestos, todos como
  `aeris_app`:
  - Un test que compara el **conjunto exacto de columnas** que devuelve cada función con el
    esperado.
  - `aeris_app` no puede leer `token_hash`.
  - `aeris_app` no puede actualizar `password_hash`, `failed_login_count` ni `locked_until`.
  - Sin UPDATE ni DELETE sobre `audit_log`.
  - Las funciones llamadas con el tenant A no tocan datos del B.
  - El contador de fallos persiste tras `ROLLBACK`.
  - PUBLIC no puede ejecutar las funciones.
  - Un token de A usado con el tenant B da 401; si el usuario no pertenece al tenant del token, 401
    y no 500.
- Terminado cuando: `alembic upgrade head` en local funciona; el `downgrade` se prueba **solo en
  local**; tests anteriores en verde sin omitidos; `er.md` actualizado.

**T05 · Verificar el modelo existente y la última sincronización (reducida)** · db-security
- Verificado contra la 0001: `tenant.auto_approval_enabled` ya existe (con `UPDATE` por columnas
  para `aeris_app` sobre `name`, `logo_key` y `auto_approval_enabled`); `credential` ya tiene las
  restricciones de tipo (`gas` / `rite`), categoría (`any_load` / `under_3kg`), categoría por tipo,
  número no vacío y unicidad `(tenant_id, user_id, type)`. La última sincronización por técnico
  sale de `MAX(received_at)` de `sync_operation` por usuario, con índice existente
  `(tenant_id, user_id, received_at)`. **No hace falta migración** salvo que D6 decida otra cosa.
- Qué: confirmar por escrito que no falta nada y entregar a backend-dev la consulta de última
  sincronización (T16). Se mantiene el número T05 para no romper referencias.
- Dependencias: T01 (D6).
- Tests primero: **sí.** Un test de la consulta con aislamiento (el máximo es de la empresa del
  usuario; un técnico sin operaciones devuelve «sin datos»).
- Terminado cuando: nota de verificación entregada y test en verde; si D6 exige cambio, se abre una
  migración nueva con su test.

**T06 · Auditoría operativa con lista blanca** · backend-dev
- Qué: servicio de escritura en `audit_log` (`tenant_id, user_id, timestamp_utc, entity, entity_id,
  action_type, delta_payload`) con tipos de acción de auth (bloqueo, desbloqueo, invitación,
  recuperación, contraseña provisional, desactivación) y de gestión (usuario, empresa, credencial).
  **`delta_payload` con lista blanca de claves por `action_type`**: sin email ni nombre (la persona
  se referencia por `entity_id`). Esto reinterpreta la propuesta de P31 de `decisiones-modelo.md`
  (`{field_changed, old_value, new_value}`), que podría arrastrar datos personales; P31 sigue sin
  decidir y la cierra la revisión RGPD (T24). Los **fallos de login con email inexistente** no van
  a `audit_log`: solo al log estructurado, sin el email.
- Dependencias: T04.
- Tests primero: **sí.** Auditoría y privacidad. El test de **lista blanca** (cada `action_type`
  solo admite sus claves; cualquier otra falla) sustituye a una búsqueda de secretos.
- Terminado cuando: tests en verde, con aislamiento y que la app no puede hacer UPDATE ni DELETE
  sobre `audit_log`.

**T07 · Hash de contraseñas (Argon2id)** · backend-dev
- Qué: servicio de hash y verificación, política (mínimo 10 caracteres), parámetros por variable de
  entorno, re-hash al login si los parámetros cambian (P3). Nunca se registra la contraseña ni su
  hash.
- Dependencias: T03 aprobada, T01 (P3).
- Tests primero: **sí.** Seguridad.
- Terminado cuando: tests de longitud, verificación, re-hash y de que nada sensible llega a los
  logs; parámetros medidos en el servidor real y anotados.

**T08 · Token de acceso y verificador real** · backend-dev
- Qué: emisión y verificación del token de acceso (15 min, cookie httpOnly/Secure/SameSite=Lax) con
  el claim `tenant_id`; sustituye a `verify_token_tenant` (hoy 401 siempre). Roles y `active`
  leídos de la BD en cada petición (recomendación de P1). Clave solo por variable de entorno.
- Dependencias: T03, T04, T01 (P1).
- Tests primero: **sí.** Cimiento del aislamiento: el `tenant_id` sale solo del token; uno en el
  cuerpo o cabecera se ignora; sin token no se lee nada; token caducado, manipulado, de usuario
  desactivado o de un usuario que no pertenece al tenant del token da 401 (no 500).
- Terminado cuando: los tests de `test_tenancy_http.py` pasan con el verificador real; cookies con
  los atributos correctos (test).

**T09 · Login, bloqueo e intentos** · backend-dev
- Qué: `POST /api/v1/auth/login` con `login_lookup`; bloqueo al 5.º fallo durante 15 min y
  desbloqueo automático; límite por IP (P5; ver PD2); misma respuesta para email inexistente,
  contraseña errónea y cuenta bloqueada; **si el email no existe, se verifica Argon2 contra un hash
  ficticio** para igualar tiempos; contador que sobrevive al rollback; auditoría de bloqueo y
  desbloqueo; aviso por email al bloquearse (propuesta del ADR): **uno por bloqueo y en segundo
  plano**. La IP de origen (`X-Forwarded-For`) solo se acepta del proxy configurado por entorno.
  Minimizar lo que se guarda de IP y dispositivo.
- Dependencias: T04, T06, T07, T08, T01 (P5).
- Tests primero: **sí.** Seguridad crítica.
- Terminado cuando: test 6 del ADR en verde (incluido que el límite por IP no bloquea cuentas
  ajenas y que un usuario desactivado no puede autenticarse para nada); test de que con email
  inexistente se ejecuta la verificación ficticia; restablecer la contraseña desbloquea la cuenta
  (test); diferencias de tiempo medidas y anotadas para T24.

**T10 · Refresco, sesión diaria y cierre de sesión** · backend-dev
- Qué: `POST /auth/refresh` (rotativo, hash en `auth_session`, reutilización revoca la familia) y
  `POST /auth/logout`. Caducidad a las 23:59 de Europe/Madrid guardada en UTC, incluidos los
  cambios de hora. Revocación al desactivar (la acción está en T16).
- Dependencias: T04, T08; **el margen de gracia de P2 decidido antes de escribir el test.**
- Tests primero: **sí.** Seguridad.
- Terminado cuando: tests 5, 8 (sesión) y 9 del ADR en verde con el reloj simulado en los días de
  cambio de hora; la rotación no prolonga la sesión más allá de las 23:59; un cambio de contraseña
  revoca las sesiones del usuario.

**T11 · CSRF de doble envío** · backend-dev
- Qué: protección en las peticiones que modifican datos; las de lectura no la exigen.
- Dependencias: T08.
- Tests primero: **sí.** Seguridad.
- Terminado cuando: test 7 del ADR en verde.

**T12 · Invitación y recuperación de contraseña** · backend-dev
- Qué: `POST /auth/invite/accept`, `POST /auth/password/forgot`, `POST /auth/password/reset` y la
  emisión de invitaciones (la usa T16). Tokens de un solo uso, solo hash en BD, invitación 72 h y
  recuperación 1 h; uno nuevo invalida los anteriores del mismo tipo y usuario; el token viaja en
  el cuerpo de un POST, nunca en la ruta ni en la query (**H2**; con test de que no llega al log de
  acceso); respuesta idéntica exista o no el email, con el trabajo en segundo plano; **el trabajo
  en segundo plano no persiste el token en claro** (guarda solo `auth_token.id` o lo lleva en
  memoria), con test; cambiar la contraseña invalida los tokens pendientes y revoca sesiones.
  Emails por Mailpit en local, textos en catálogos. Invitar a un email de otra empresa se rechaza
  sin revelar a quién pertenece (texto por definir, P6). La enumeración de emails al invitar es un
  **riesgo aceptado** que se acota limitando las invitaciones por administrador y auditándolas.
- Dependencias: T04, T06, T07, T01 (P6).
- Tests primero: **sí.** Seguridad.
- Terminado cuando: tests 3 y 4 del ADR en verde; test de que el token en claro no aparece en
  ninguna tabla ni log; correo recibido en Mailpit en es y en en.

**T13 · Desbloqueo por el administrador** · backend-dev
- Qué: el administrador envía el enlace de recuperación o asigna una **contraseña provisional**
  (cambio obligatorio, caduca en 24 h, auditada sin guardar la contraseña), con la función (6) de
  T04. Los endpoints no figuran en la Definición §8 (duda D4).
- Dependencias: T06, T09, T10, T12.
- Tests primero: **sí.** Seguridad y auditoría.
- Terminado cuando: test 6 del ADR (parte del administrador) en verde; solo el Administrador;
  aislamiento por endpoint (el objetivo debe ser de su empresa); provisional caducada rechazada.

**T14 · Alta interna de empresa (API o script)** · backend-dev
- Qué: la parte de aplicación del alta de empresa y primer Administrador por Aeris (Definición §9:
  «script o pantalla interna»; sin registro autoservicio). Usa la función o el script de T26. **La
  API pública no puede invocarlo.** El primer Administrador recibe invitación (T12). Forma
  concreta: D3.
- Dependencias: T04, T06, T07, T12, T26.
- Tests primero: **sí.** Tenancy: crea una empresa aislada con un único Administrador; no se puede
  invocar desde la API pública ni sin credenciales internas; email duplicado rechazado.
- Terminado cuando: empresa de prueba creada con datos ficticios, el Administrador acepta la
  invitación e inicia sesión y no ve nada de otra empresa (test de aislamiento).

**T15 · Permisos por rol y matriz parametrizada** · backend-dev
- Qué: dependencia de FastAPI que exige roles (Administrador, Gerente, Técnico y Gerente+Técnico),
  comprobada en el servidor; test parametrizado endpoint × rol, ampliado con cada endpoint nuevo
  (Definición §6).
- Dependencias: T08.
- Tests primero: **sí.** Permisos.
- Terminado cuando: la matriz cubre todos los endpoints de E1 y cada combinación; 403 sin permiso;
  roles leídos de la BD.

**T16 · API de usuarios y desactivación** · backend-dev
- Qué: `GET /users`, `POST /users` (invitar), `PATCH /users/{id}` (nombre, roles, idioma, unidad de
  presión, activar o desactivar). Desactivar revoca las sesiones y no borra. Devuelve la **fecha de
  última sincronización** (consulta de T05) y avisa al desactivar si es antigua (umbral: D6).
  Listados paginados. Solo el Administrador.
- Dependencias: T05, T06, T10, T15.
- Tests primero: **sí.** Permisos y aislamiento.
- Terminado cuando: tests de aislamiento, matriz de permisos, test 8 del ADR y auditoría en verde.

**T17 · API de empresa y aprobación automática** · backend-dev
- Qué: `GET /tenant` y `PATCH /tenant` (nombre, CIF, ajustes), incluida «Aprobación automática»
  (columna `auto_approval_enabled`, ya existente). El `tenant_id` sale solo de la sesión.
- Dependencias: T06, T15.
- Tests primero: **sí.** Permisos y aislamiento (condiciona quién aprueba).
- Terminado cuando: solo el Administrador modifica; aislamiento; cambio auditado (lista blanca);
  la matriz incluye `/tenant`.

**T18 · Credenciales del técnico (certificado de gases y carné RITE)** · backend-dev
- **BLOQUEO: no empieza hasta que la fundadora verifique el matiz de los sistemas herméticos en el
  certificado de menos de 3 kg (RD 115/2017).** Requisito previo de E1 en el plan (sección 3 y
  pendientes, responsable: la fundadora), en el Maestro (IE-8) y en la Definición. Hasta que lo
  resuelva rige «solo el límite de 3 kg». Dependencia bloqueante; no se avanza por suposición.
- Estado a 10/11/2026: la fundadora indica que lo verifica hoy en el chat. Mientras el resultado
  no quede por escrito, el bloqueo sigue. **Nota:** la fundadora ha citado «T08 sigue bloqueada»;
  en esta numeración T08 es el token de acceso y la tarea de credenciales es **T18**. El bloqueo
  se mantiene en T18; a confirmar si T08 era un error de número.
- Qué: `POST /users/{id}/credentials` y lectura. Certificado de gases (número, categoría
  «cualquier carga» / «carga inferior a 3 kg», caducidad) y carné RITE (opcional). El número no se
  edita en la OT; las erratas las corrige solo el Administrador, con auditoría. Aviso a 30 días de
  caducidad. El bloqueo de asignación (T3, T4, T5) es de E3.
- Dependencias: T06, T15 y el **bloqueo** anterior. (La tabla `credential` ya existe: T05.)
- Tests primero: **sí.** Permisos, auditoría, aislamiento y regla de dominio.
- Terminado cuando: tests de aislamiento y permisos (el técnico no edita sus credenciales) en
  verde, corrección auditada y la decisión sobre herméticos escrita, con test.

**T19 · Contrato OpenAPI y cliente generado** · backend-dev
- Qué: revisar la documentación OpenAPI de todos los endpoints de E1 (errores, cookies, CSRF),
  exportar y regenerar el cliente.
- Dependencias: T09 a T18.
- Tests primero: no. Es documentación y código generado; lo verifica el CI
  (`pnpm api-client && git diff --exit-code`).
- Terminado cuando: `pnpm api-client` sin diferencias y `typecheck` del cliente en verde.

**T20 · Web: cómo llama el navegador a la API** · frontend-dev
- Qué: implementar lo que decida P4 (recomendación: `rewrites` a mismo origen; si `API_URL` se lee
  al compilar, ruta proxy en ejecución, regla 12). Manejo de cookies y CSRF; el Service Worker no
  cachea rutas de auth. Nada de tokens en `localStorage`.
- Dependencias: T01 (P4), T19.
- Tests primero: **sí.** Seguridad.
- Terminado cuando: un login contra la API local funciona desde el navegador sin CORS ni URLs en
  el código; `typecheck`, `lint` y `test` en verde; comportamiento de `standalone` anotado.

**T21 · Web: login, recuperación y aceptar invitación** · frontend-dev
- Qué: login con **logo A horizontal** (D10), «He olvidado la contraseña», fijar contraseña desde
  la invitación (token en el fragmento `#`, enviado en el cuerpo de un POST) y cambio obligatorio
  de contraseña provisional. React Hook Form + Zod generados; es / en; la misma respuesta ante
  credenciales erróneas o cuenta bloqueada.
- Dependencias: T20.
- Tests primero: **sí** para sesión y tokens (el token del fragmento no llega a peticiones ni a
  `Referer`); la maquetación, no (Testing Library y revisión a 360 px).
- Terminado cuando: flujos completos contra la API local y Mailpit; 360 px y escritorio; foco
  visible y objetivos de 44 px; textos solo en catálogos.

**T22 · Web: «Personas», credenciales y ajustes de empresa** · frontend-dev
- Qué: menú «Personas» / «People» con «Invitar a una persona» / «Invite someone» (C2 resuelta);
  lista paginada con última sincronización; roles; desactivar con aviso; desbloquear (T13);
  credenciales (T18, cuando se desbloquee); ajustes con «Aprobación automática».
- Dependencias: T16, T17, T20 (y T18 para credenciales).
- Tests primero: **no** para la maquetación; **sí** para ocultar acciones por rol (el permiso real
  lo comprueba el servidor).
- Terminado cuando: funciona a 360 px y escritorio; se oculta lo no permitido; textos en catálogos;
  sin tipos de la API escritos a mano.

**T23 · Web: guardas de ruta por rol y versión responsive del gerente** · frontend-dev
- Qué: guardas de ruta por rol, redirección a login con sesión caducada, versión responsive del
  gerente.
- Dependencias: T21, T22.
- Tests primero: **sí** para las guardas; la parte responsive, no (revisión visual 360 / 768 /
  1024 px).
- Terminado cuando: tests de guardas en verde; revisado en los tres puntos de corte; WCAG 2.2 AA.

**T24 · Revisión de seguridad y RGPD básica de E1** · db-security
- Qué: RLS de las tablas nuevas, funciones `SECURITY DEFINER`, cookies y cabeceras, H2 y H10
  resueltas, diferencias de tiempo del login, ausencia de secretos y tokens en logs y tablas.
  **RGPD:** base legal y plazos de retención de `auth_session`, `auth_token` e IP; anonimización
  de `app_user` sin romper `audit_log_user_fk` (`ON DELETE RESTRICT`; verificado: los usuarios no
  se borran); decisión de P31 (datos personales en `audit_log`). Nota para E8: **tras restaurar
  una copia, revocar todas las sesiones y tokens**.
- Dependencias: T02 a T23 y T26, **salvo T18 si se aplaza**.
- Tests primero: no. Es una revisión; los hallazgos que requieran código llevan su test.
- Terminado cuando: hallazgos clasificados con su etapa; ninguno bloqueante abierto.

**T25 · Cierre de E1** · fundadora + equipo
- Qué: demo de 20 minutos a la fundadora y al técnico experto; ejecución de los 12 puntos de
  «Pruebas previstas en E1» del ADR; actualizar el ADR 0004 con lo confirmado (**solo si la
  fundadora lo indica**) y el plan; etiqueta de versión. **Pendiente que se anota, sin editar la
  Definición:** corregir la Definición §9 (fila «PWA», «30 días con uso») cuando el ADR pase a
  «Aceptado».
- Dependencias: T24.
- Tests primero: no.
- Terminado cuando: tests de aislamiento y permisos en verde en el CI, demo hecha y etiqueta creada
  por la fundadora.

**T26 · Alta de empresa y primer Administrador (BD)** · db-security
- Qué: función restringida (función (9) de T04) o script ejecutado como `aeris_owner` que crea el
  `tenant` y su primer Administrador en una sola transacción. **La API pública (`aeris_app`) no
  puede invocarlo.** Nota verificada en la 0001: las políticas incluyen a `aeris_owner` (sin
  BYPASSRLS), así que para dar de alta una empresa hay que fijar primero `app.tenant_id` con el
  UUID de la empresa nueva.
- Dependencias: T04.
- Tests primero: **sí.** Aislamiento y permisos de BD: `aeris_app` no ejecuta la función; la
  empresa creada es invisible para otras.
- Terminado cuando: alta de una empresa ficticia reproducible; tests en verde; T14 puede usarla.

## 2. Dependencias y orden sugerido

Orden habitual del CLAUDE.md §12: `db-security` (modelo) → `backend-dev` (API) → `frontend-dev`
(pantallas) → `db-security` (revisión).

1. **Primero, en paralelo:** T01 (decisiones) y T02 (no depende de nada). T18 queda parada hasta
   que se resuelva su bloqueo.
2. **Tras T01 (con P2, P5, P6 confirmados):** T04, luego T26 y T05; T03 en paralelo.
3. **Núcleo de auth (backend-dev):** T06 → T07 → T08 → (T09, T10, T11) → T12 → T13. T14 en cuanto
   existan T12 y T26.
4. **Gestión:** T15 → T16 y T17 → T18 (al levantar el bloqueo) → T19.
5. **Front:** T20 → T21 → T22 → T23.
6. **Cierre:** T24 → T25.

Camino crítico: T01 → T04 → T08 → T09/T10 → T12 → T16 → T19 → T20 → T22 → T24.
Si T18 sigue bloqueada al final, el resto de E1 puede cerrarse y T18 se traslada con decisión
expresa de la fundadora (T24 la excluye en ese caso).

## 3. Puntos [PARA CONFIRMAR EN E1] del ADR 0004

**Ninguno está decidido.** Cada recomendación es la del ADR o una propuesta razonada; se decide en
T01. Marcadores `[PARA CONFIRMAR EN E1]` en `docs/adr/0004-autenticacion.md` (comprobados con
`grep`): líneas 3, 72, 75, 89, 105, 116, 173, 187, 200, 209, 232, 245 y 325. Las líneas 3, 72 y 325
son resúmenes.

**Equivalencia con el ADR:** P1 = punto 1; P2 = punto 2; P3 = punto 3; P4 = punto 4; P5 = punto 6
(límite por IP); P6 = punto 7; P7 = punto 8; P8 = «Pendientes» (línea 325). El punto 5 del ADR
(sesión diaria) está DECIDIDO el 8/11/2026 y no es un P. Solo se usan P1 a P8.

**Orden de confirmación:** P2, P5 y P6 antes de T04; P1 y P3 antes de T03; P4 antes de T20.

### P1 · Formato y duración del token de acceso (ADR punto 1, línea 75)

- Contexto: 15 min, cookie httpOnly y `tenant_id` como única fuente de la empresa están fijados.
  Falta el formato, el algoritmo, la rotación de la clave y la tolerancia de reloj.
- Opciones: (a) JWT firmado con claims mínimos (`sub`, `tenant_id`, `exp`, `jti`); (b) token opaco
  guardado en BD y consultado en cada petición.
- Recomendación: **(a)**, clave simétrica en variable de entorno, y roles y `active` leídos de la
  BD en cada petición. Los cambios de rol y desactivaciones surten efecto sin esperar 15 min y el
  token no lleva datos personales. Coste: una consulta por petición y una librería JWT nueva
  (propuesta pendiente de aprobación, T03). Algoritmo, rotación de clave y tolerancia de reloj no
  constan en las fuentes y hay que decidirlos.
- Dependen: T03, T08, T10, T15, T20.

### P2 · Refresco: rotación, almacenamiento y revocación (ADR punto 2, línea 89)

- Contexto: rotativo, cookie httpOnly/Secure/SameSite=Lax, revocable; caduca a las 23:59 de
  Europe/Madrid (sesión diaria). Abierto: margen de gracia para dos refrescos casi simultáneos
  (varias pestañas, reintentos de red).
- Opciones: (a) valor opaco guardado como hash en `auth_session` con `family_id` y `replaced_by`,
  rotado en cada uso; (b) JWT de refresco sin estado.
- Recomendación: **(a)**, con detección de reutilización (revoca la familia) y `Path` limitado a
  las rutas de auth. (b) no permite revocar. Margen de gracia: no hay datos en las fuentes; se
  propone un valor corto (pocos segundos) o ninguno, a elegir por la fundadora, porque sin margen
  una red inestable puede cerrar sesiones. **Debe decidirse antes de T04 y del test de T10.**
- Dependen: T04, T10.

### P3 · Algoritmo de hash de contraseñas (ADR punto 3, línea 105)

- Contexto: Argon2id y mínimo 10 caracteres están decididos. Abierto: librería, parámetros
  (memoria, iteraciones, paralelismo) y política de re-hash.
- Opciones: (a) `argon2-cffi` con sus valores por defecto como punto de partida; (b) `argon2-cffi`
  con parámetros medidos en el servidor real desde el principio; (c) otra librería.
- Recomendación: **(a) y medir después**, parámetros por variable de entorno y re-hash al login si
  cambian. Dependencia nueva: propuesta pendiente de aprobación (T03).
- Dependen: T03, T07, T09.

### P4 · Cómo llama el navegador a la API (ADR punto 4, línea 116)

- Contexto: hoy `apps/web` no tiene `rewrites` y `API_URL` es solo de servidor. El prefijo de la
  API es `/api/v1`.
- Opciones: (a) `rewrites` de Next que reenvían `/api/*` a FastAPI (mismo origen); (b) navegador
  directo a otro origen con CORS y cookies con credenciales; (c) controladores de ruta de Next como
  proxy.
- Recomendación: **(a)**: con un único origen, las cookies SameSite=Lax y el CSRF funcionan sin
  CORS. A verificar: si `rewrites` con `output: "standalone"` lee `API_URL` al compilar (entonces,
  ruta proxy `/api/[...path]` en ejecución, regla 12) y si el navegador usa `/api/v1/*` tal cual o
  un prefijo propio.
- Dependen: T20, T21, T22 y, indirectamente, T11.

### P5 · Límite por IP y reinicio del contador (ADR punto 6, líneas 173, 187 y 200)

- Contexto: bloqueo de cuenta a los 5 fallos, 15 min y las tres vías de desbloqueo ya están
  decididos (8/11). Abierto: ventana y límite por IP, cuándo se reinicia el contador sin login
  correcto, y el aviso por email al bloquearse (propuesta del ADR).
- Opciones: (a) por cuenta y por IP, sin Redis, en PostgreSQL (ver PD2); (b) solo por cuenta
  (permite bloqueo malicioso); (c) solo por IP o servicio externo.
- Recomendación: **(a) ambas**, contador a cero tras login correcto. Los valores de ventana y
  límite por IP **no constan en las fuentes**: los fija la fundadora o se arranca con valores
  conservadores medidos en el piloto, nunca inventados aquí. Detrás de un proxy o túnel, la IP
  debe leerse solo de la cabecera del proxy configurado por entorno (D8).
- Dependen: T04, T09, T13.

### P6 · Tokens de invitación y de recuperación (ADR punto 7, línea 209)

- Contexto: un solo uso, 72 h y 1 h, solo el hash en BD, respuesta idéntica exista o no el email.
  Abiertos: consulta por token sin contexto de empresa, dónde viaja el token y el texto cuando el
  email ya pertenece a otra empresa.
- Opciones: consulta: (a) función `SECURITY DEFINER` acotada; (b) abrir sesión con el `tenant_id`
  de una función previa. Transporte: (a) fragmento `#` y cuerpo de un POST; (b) ruta o query.
  Email de otra empresa: rechazo con mensaje genérico (única opción coherente con el email único
  global).
- Recomendación: **(a) y (a)** (resuelve la H2). Texto del rechazo: lo redacta el equipo con la
  identidad verbal y lo aprueba la fundadora.
- Dependen: T04, T12, T14, T21.

### P7 · Qué se bloquea con la sesión caducada y sin red (ADR punto 8, líneas 232 y 245)

- Contexto: decidido que el técnico termina el parte en local y que al volver la red se pide la
  contraseña antes de sincronizar. Abierto: qué está bloqueado mientras tanto.
- Opciones: (a) bloqueo estricto de toda llamada al servidor (pull, push, descarga del informe),
  con lo local siempre disponible; (b) además permitir crear registros nuevos offline con UUID
  local, sin leer nada nuevo; (c) pedir contraseña también sin red contra un hash local.
- Recomendación: **(a)**; (b) ya es lo normal del ADR 0002; (c) se descarta por guardar un hash de
  contraseña en el móvil. Depende de la prueba en iPhone real. La implementación completa es de E4;
  en E1 solo quedaría la parte de auth (D7).
- Dependen: sobre todo E4; en E1, T10, T20 y T21.

### P8 · Confirmación global de los puntos 1 a 4 y de lo pendiente (ADR «Pendientes», línea 325)

- Contexto: la sección «Pendientes» del ADR repite que los puntos 1 a 4, el límite por IP, los
  tokens y lo bloqueado sin red están por confirmar.
- Opciones: (a) confirmar P1 a P7 tal cual en un solo acto; (b) confirmar uno a uno; (c) aplazar
  los de menor riesgo a mitad de E1.
- Recomendación: **(b)**, con P2, P5 y P6 antes de T04 y P1 y P3 antes de T03.
- Depende: T01 y, por tanto, todo el código de auth.

## 4. Propuestas de diseño nuevas (pendientes de confirmación)

**Ninguna está decidida.** Las dos las propone la revisión de db-security; se confirman en T01.

### PD1 · Retirar el UPDATE de tabla completa de `aeris_app` sobre `app_user`

**[Propuesta pendiente de confirmación]**

- Hecho verificado: la 0001 concede `SELECT, INSERT, UPDATE` sobre `app_user` entera a `aeris_app`
  (línea 218), así que la RLS limita por empresa pero no por columna (H10 de `e0-cierre.md`).
- Propuesta: en la migración de T04, `REVOKE UPDATE ON app_user FROM aeris_app` y conceder solo
  `UPDATE (name, language, pressure_unit, roles, active)`. `password_hash`, `failed_login_count`,
  `locked_until`, `must_change_password` y `password_expires_at` solo cambian mediante las funciones
  `SECURITY DEFINER`. Lo que coincide con las columnas de la 0001: `name`, `email`, `password_hash`,
  `active`, `roles`, `language`, `pressure_unit`. `email` queda fuera porque no hay flujo definido
  de cambio de email (D13 posible).
- Justificación: un fallo en un endpoint de usuarios no podría cambiar contraseñas, desbloquear
  cuentas ni saltarse la auditoría del bloqueo.
- Alternativas: (b) mantener el UPDATE y añadir un disparador que rechace cambios en las columnas
  sensibles fuera de las funciones; (c) todo cambio de `app_user` por funciones.
- Riesgo: una columna nueva no cubierta por el `GRANT` falla en silencio al intentar actualizarla
  (se detecta con test); el `INSERT` sigue siendo de tabla completa, por lo que la invitación podría
  insertar un `password_hash` (se acota por código y test, o con `INSERT` por columnas).

### PD2 · Tabla global de límite por IP

**[Propuesta pendiente de confirmación]**

- Propuesta: tabla `auth_ip_attempt` **sin `tenant_id`**, que es una excepción a la regla 1 de
  CLAUDE.md §7 (la tabla no es de negocio). Guarda la IP truncada (por ejemplo /24 en IPv4 y /48 en
  IPv6) o un HMAC con clave del entorno, un contador, la ventana y la fecha. Solo accesible desde
  funciones `SECURITY DEFINER` de `aeris_auth`; `aeris_app` sin permisos directos; retención corta
  (plazo por decidir, D12) purgada por la función (8) de T04.
- Justificación: el límite por IP (P5) se hace antes de conocer la empresa, así que no puede llevar
  `tenant_id`; en PostgreSQL evita añadir Redis y sobrevive a reinicios.
- Alternativas: (b) memoria del proceso (se pierde al reiniciar y no se comparte entre procesos);
  (c) Redis (solo si el volumen lo justifica, CLAUDE.md §4); (d) no limitar por IP y asumir el
  bloqueo malicioso de cuentas.
- Riesgo: la IP es dato personal (RGPD): truncarla o cifrarla, plazo corto y entrada en la revisión
  de T24; una tabla escrita en cada intento puede llenarse (purga y tope); detrás de proxy la IP
  puede ser la del proxy (D8). Requiere anotar la excepción en `er.md` y, si procede, en el ADR.

## 5. Contradicciones, dudas y riesgos

### 5.1 Contradicciones

Resueltas el 10/11/2026:

- **C1 · Duración de la sesión (resuelta).** Manda el ADR 0004 (decisión del 8/11/2026: sesión
  diaria hasta las 23:59 de Europe/Madrid) sobre la Definición §9 y D19 («30 días con uso»). La
  Definición se corregirá cuando el ADR pase a «Aceptado»; no se edita ahora (anotado en T25).
- **C2 · Nombre de las pantallas (resuelta).** Menú «Personas» / «People» y «Invitar a una
  persona»; no «Usuarios / Nuevo usuario».

Siguen abiertas (señaladas, no resueltas):

- **C3 · Cuándo se verifica lo de los herméticos.** El Maestro dice «antes de E1»; el plan lo pone
  como requisito dentro de E1 y en pendientes «Antes de: E1». Aquí es bloqueo de T18.
- **C4 · Puntos «decididos» y «para confirmar».** El ADR lista como [DECIDIDO] el token de 15 min y
  el refresco rotativo en cookies, pero los puntos 1 y 2 llevan [PARA CONFIRMAR EN E1]. Se
  interpreta que el qué está decidido y el cómo abierto.
- **C5 · Endpoints.** La Definición §8 solo da ejemplos; no figuran la contraseña provisional, el
  desbloqueo por el administrador, el cambio obligatorio ni la última sincronización.
- **C6 · Función de login.** `decisiones-modelo.md` P10 dice que `login_lookup` devuelve también
  `failed_login_count` y `locked_until`; la 0001 devuelve cuatro columnas (id, tenant_id,
  password_hash, active). Es coherente con el ADR (llega con T04) pero P10 describe un estado que
  aún no existe.
- **C7 · Referencia a P34.** La revisión cita P34 de `decisiones-modelo.md` para la retención de
  `auth_session`, `auth_token` e IP; P34 solo trata índices, particionado y la retención de
  `sync_operation` (a decidir en E7). Esa retención no está definida en ningún sitio (D12).
- **C8 · Número de la tarea bloqueada.** La fundadora citó «T08 sigue bloqueada»; T08 es el token
  de acceso y el bloqueo está en T18 (credenciales). Se mantiene en T18; pendiente de confirmar.
- **C9 · P31 frente a la lista blanca.** P31 propone `delta_payload` con `{field_changed,
  old_value, new_value}` y admite datos personales; la revisión pide lista blanca sin email ni
  nombre. P31 sigue sin decidir (T24).

### 5.2 Dudas

| ID | Estado | Asunto |
|---|---|---|
| D1 | **Resuelta 10/11/2026** | `/health`, «opción 4»: arreglo general en T02 |
| D2 | Abierta | Matiz de herméticos: la fundadora lo verifica el 10/11; falta por escrito |
| D3 | Abierta | Alta interna de empresa: ¿script o pantalla interna? |
| D4 | Abierta | Nombres de endpoints no definidos (C5) |
| D5 | Abierta | ¿El Administrador puede acumular Técnico? ¿Último Administrador? |
| D6 | Abierta | Origen y umbral de «última sincronización antigua» |
| D7 | Abierta | ¿Algo de la sesión caducada sin red entra en E1 o todo en E4? |
| D8 | Abierta | IP de origen detrás de proxy o túnel |
| D9 | Abierta | Idioma del email de invitación |
| D10 | **Resuelta 10/11/2026** | Logo A horizontal |
| D11 | **Resuelta 10/11/2026** | Mailpit en local hasta antes de E8; no bloquea E1 |
| D12 | Abierta (nueva) | Retención y purga de auth; quién la ejecuta |

Detalle de las opciones y recomendaciones (también para las resueltas):

- **D1 (resuelta).** Decisión: cualquier petición falla rápido y controlada (503) sin BD, con
  límites de conexión y de pool en el motor. Aplicada en T02.
- **D2 (abierta).** Opciones: (a) la fundadora lo verifica con el texto del RD 115/2017 y lo anota
  en el Maestro; (b) lo valida con el técnico experto o un asesor; (c) se mantiene «solo el límite
  de 3 kg» y se avanza. Recomendación: (a) o (b) por escrito, y (c) como regla provisional ya
  vigente; T18 no empieza hasta tener la nota.
- **D3 (abierta).** Opciones: (a) script de línea de comandos como `aeris_owner`; (b) pantalla
  interna; (c) endpoint con credencial interna. Recomendación: (a), el más pequeño y que no expone
  nada en la API pública; la pantalla puede llegar después. Afecta a T14 y T26.
- **D4 (abierta).** Opciones: proponer nombres en T13 y T16 y añadirlos al contrato; o fijarlos
  antes. Recomendación: que backend-dev los proponga en T13/T16 y la fundadora los confirme.
- **D5 (abierta).** Opciones: (a) el Administrador puede acumular Técnico; (b) no. Recomendación:
  (a) como en la tabla de permisos («Admin, si también es técnico»), y bloquear desactivar o quitar
  el rol al último Administrador activo. Afecta a T15 y T16.
- **D6 (abierta).** Origen: `MAX(received_at)` de `sync_operation` por usuario (verificado, con
  índice). Umbral de «antigua»: no consta. Opciones: un umbral fijo, uno por ajuste de empresa, o
  mostrar solo la fecha sin aviso automático. Recomendación: umbral fijo en configuración, valor
  que fije la fundadora con el técnico experto.
- **D7 (abierta).** Opciones: (a) todo en E4 y en E1 solo el servidor; (b) pantalla de contraseña
  al recuperar red en E1. Recomendación: (a), porque la cola es de E4.
- **D8 (abierta).** Opciones: (a) cabecera `X-Forwarded-For` solo del proxy configurado por
  entorno; (b) IP directa de la conexión. Recomendación: (a) con la lista de proxies de confianza
  por variable de entorno.
- **D9 (abierta).** Opciones: (a) el Administrador elige el idioma al invitar; (b) el de la
  empresa; (c) el del navegador al aceptar. Recomendación: (a), porque `language` es obligatorio en
  `app_user` (la 0001 no tiene valor por defecto).
- **D10 (resuelta).** Logo A horizontal en el login (T21).
- **D11 (resuelta).** En local, Mailpit hasta antes de E8; el proveedor de producción sigue
  [PENDIENTE] y no bloquea E1.
- **D12 (nueva, abierta).** Retención de `auth_session`, `auth_token` e IP, y quién ejecuta la
  purga (función (8) de T04). Opciones: (a) la ejecuta la propia API al iniciar sesión o un trabajo
  periódico con la función `SECURITY DEFINER`; (b) un script de mantenimiento como `aeris_owner`
  lanzado a mano; (c) conservar todo hasta E7. Plazos: no constan en las fuentes. Recomendación:
  (b) mientras no haya hosting, plazos cortos (caducados + margen) fijados por la fundadora con la
  revisión RGPD, y que T24 recoja base legal y plazos.

### 5.3 Riesgos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| T01 se retrasa y bloquea T03–T13 | Alto | P2, P5 y P6 primero; adelantar T02 |
| T18 sigue bloqueada al cierre | Medio | Dejarla fuera con decisión expresa |
| Bloqueo malicioso de cuentas | Medio | 15 min, tres vías de desbloqueo, límite por IP |
| Contador de fallos perdido por rollback | Alto | Función persistente; test (T04, T09) |
| Token en logs de acceso o en tabla de trabajos | Alto | Cuerpo del POST; solo `auth_token.id`; test |
| Enumeración de emails al invitar | Medio | Riesgo aceptado; limitar invitaciones; auditar |
| `X-Forwarded-For` falsificado | Medio | Solo del proxy configurado por entorno |
| Cambio de contraseña sin revocar sesiones | Alto | Revoca sesiones e invalida tokens; restablecer desbloquea |
| Copias de seguridad con sesiones y tokens vivos | Medio | Tras restaurar (E8), revocar todo; nota en T24 |
| IP y `device_id` como dato personal | Medio | Minimizar, truncar y purgar (PD2, D12) |
| Aviso por email al bloquearse usado como correo basura | Bajo | Uno por bloqueo y en segundo plano |
| Cambios de hora y sesión de las 23:59 | Medio | Reloj simulado (T10) |
| Aislamiento roto por funciones `SECURITY DEFINER` | Alto | Conjunto mínimo de columnas; tests; T24 |
| Dependencias nuevas sin aprobar | Bajo | T03 antes de instalar |
| ~27 h ajustadas para 26 tareas | Medio | Estimar por tarea; mover T23 o T18 si hace falta |
| `standalone` de Next fija `API_URL` al compilar | Medio | Ruta proxy en ejecución (P4) |

## 6. Estado del ADR 0004

El ADR 0004 **sigue en «Propuesta»** hasta que la fundadora confirme los puntos de la sección 3.
Este documento no lo modifica. Cualquier cambio de estado del ADR lo propone el equipo en T25 y lo
aprueba la fundadora; la corrección de la Definición §9 se hace después, no antes.
