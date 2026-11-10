# Aeris · E1 dividida en tareas

Versión 0.1 · 10/11/2026 · Fuentes: `CLAUDE.md` v1.2, `docs/plan-desarrollo.md` (sección 3, E1, y
sección 5), Definición del Aplicativo v1.4 (secciones 6, 7, 8, 9 y 12), Documento Maestro v1.6
(sección 7, credenciales), `docs/adr/0004-autenticacion.md`, `docs/adr/0001-aislamiento-rls.md`,
`docs/e0-cierre.md` (H2, H10) y `apps/api/README.md`. Formato tomado de `docs/e0-tareas.md`.

Estado: **borrador a confirmar por la fundadora.** Nada de esto está decidido. Todavía no hay código
de E1. Las horas por tarea **no se estiman aquí**: el plan fija ~27 h de tiempo tuyo para E1
(10/11 – 24/11) y las estimaciones por tarea se acuerdan al confirmar este documento.

> **Nota sobre el ADR 0004.** El ADR 0004 (autenticación) **sigue en «Propuesta»** y este documento
> no lo cambia ni lo edita. No se escribe código de auth (T07 a T13) hasta que la fundadora confirme
> los puntos [PARA CONFIRMAR EN E1] de la sección 3. Cuando los confirme, el ADR se actualiza en
> una tarea aparte (T25); no antes.

## 1. Tareas

Convenciones válidas para todas las tareas que añaden endpoints:

- Un **test de aislamiento entre empresas** por endpoint nuevo (usuario de la empresa A contra datos
  de la B; un `tenant_id` enviado por el cliente se ignora).
- **Auditoría** de lo que modifican (`audit_log`, solo inserción, sin contraseñas, tokens ni datos
  personales innecesarios) y logs con `request_id` y `tenant_id`.
- Textos visibles y emails **solo en catálogos** es / en (nada escrito en el código).
- Endpoint documentado en el OpenAPI y **`pnpm api-client` regenerado**, sin diferencias en CI.
- Ninguna dependencia se añade sin proponerla antes: ver T03.
- Los commits los hace la fundadora; cada tarea termina proponiendo mensaje y archivos.

### 1.1 Resumen

| ID | Título | Agente | Depende de | Tests 1.º |
|---|---|---|---|---|
| T01 | Confirmar los puntos del ADR 0004 | fundadora | este documento | no |
| T02 | Fallo rápido sin BD en toda la API (`/health` opción 4) | backend-dev | nada | sí |
| T03 | Propuesta de dependencias de auth | backend-dev | T01 (puntos 1 y 3) | no |
| T04 | Migración de auth: bloqueo, sesiones, tokens, funciones | db-security | T01 | sí |
| T05 | Migración: ajustes de empresa, última sync, credenciales | db-security | T01, T04 | sí |
| T06 | Auditoría operativa | backend-dev | T04 | sí |
| T07 | Hash de contraseñas (Argon2id) | backend-dev | T03 | sí |
| T08 | Token de acceso y verificador real | backend-dev | T03, T04 | sí |
| T09 | Login, bloqueo e intentos | backend-dev | T04, T07, T08 | sí |
| T10 | Refresco, sesión diaria y cierre de sesión | backend-dev | T04, T08 | sí |
| T11 | CSRF de doble envío | backend-dev | T08 | sí |
| T12 | Invitación y recuperación de contraseña | backend-dev | T04, T07, T06 | sí |
| T13 | Desbloqueo por el administrador | backend-dev | T09, T12 | sí |
| T14 | Alta interna de empresa | backend-dev | T04, T07, T12 | sí |
| T15 | Permisos por rol y matriz parametrizada | backend-dev | T08 | sí |
| T16 | API de usuarios y desactivación | backend-dev | T10, T15, T06 | sí |
| T17 | API de empresa y aprobación automática | backend-dev | T05, T15, T06 | sí |
| T18 | Credenciales del técnico (**BLOQUEADA**) | backend-dev | T05, T15, T06, bloqueo | sí |
| T19 | Contrato OpenAPI y cliente generado | backend-dev | T09–T18 | no |
| T20 | Web: cómo llama el navegador a la API | frontend-dev | T01 (punto 4), T19 | sí |
| T21 | Web: login, recuperación y aceptar invitación | frontend-dev | T20 | sí |
| T22 | Web: «Personas», credenciales y ajustes | frontend-dev | T20, T16–T18 | sí |
| T23 | Web: guardas de ruta por rol y responsive | frontend-dev | T21, T22 | sí |
| T24 | Revisión de seguridad básica de E1 | db-security | T02–T23 | no |
| T25 | Cierre: demo, ADR, etiqueta | fundadora + equipo | T24 | no |

### 1.2 Detalle

**T01 · Confirmar los puntos del ADR 0004** · fundadora (con apoyo de db-security y backend-dev
para resolver dudas)
- Qué: decidir los ocho puntos de la sección 3 de este documento. Sin decisión, T03 a T13 no
  empiezan.
- Dependencias: este documento confirmado.
- Tests primero: no. Es una decisión, no código.
- Terminado cuando: cada punto de la sección 3 tiene respuesta escrita por la fundadora (en este
  documento o en el ADR, según indique ella).

**T02 · Fallo rápido sin base de datos en toda la API (`/health`, opción 4)** · backend-dev
- Qué: hoy solo `GET /api/v1/health` tiene límite propio (`HEALTH_DB_TIMEOUT_S`, `health.py`).
  Hay que conseguir que **cualquier petición** que necesite la BD falle rápido y con error genérico
  (503 sin detalles) cuando la BD no responde, resolución del nombre incluida, y revisar los hilos
  abandonados (ejecutor de 4 hilos; un hilo bloqueado en libpq no se puede cancelar). Fuentes:
  ADR 0001 (Pendientes, «Fallo rápido sin base de datos») y `apps/api/README.md`.
  **Aviso:** la expresión «opción 4» no aparece literalmente en ninguna de esas fuentes; ver la
  duda D1 de la sección 5. El diseño concreto se propone antes de implementar y no está decidido.
- Dependencias: ninguna (se puede hacer ya).
- Tests primero: **sí.** Es robustez y seguridad (no dejar hilos ni conexiones colgadas, no filtrar
  detalles) y se puede simular con un host inexistente o una BD que no contesta.
- Terminado cuando: con la BD parada o con el host sin resolver, una ruta con sesión de empresa
  responde en menos del límite configurado con un error genérico; `/health` sigue igual; no se
  acumulan hilos tras N peticiones fallidas (test); error sin trazas ni rutas; `ruff`, `mypy` y
  `pytest` en verde; `apps/api/README.md` y el pendiente del ADR 0001 actualizados.

**T03 · Propuesta de dependencias de auth** · backend-dev
- Qué: redactar la propuesta (no instalar) de las dependencias nuevas. El ADR 0004 indica que no hay
  JWT ni Argon2 en `apps/api/pyproject.toml`. **Propuesta pendiente de aprobación:** una librería
  JWT (si se confirma la opción (a) del punto 1) y una de Argon2id, por ejemplo `argon2-cffi`
  (punto 3). Cada una con justificación, alternativa de no añadirla, licencia y mantenimiento.
  Cualquier otra que surja (p. ej. limitador de peticiones) se anota aquí, no se instala.
- Dependencias: T01 (puntos 1 y 3).
- Tests primero: no. Es un texto de propuesta; no hay lógica.
- Terminado cuando: la fundadora aprueba o rechaza cada dependencia por escrito; solo entonces se
  tocan `pyproject.toml` y `uv.lock`.

**T04 · Migración de auth** · db-security
- Qué: migración nueva (la 0001 no se edita) con: `failed_login_count` y `locked_until` en
  `app_user`; campos de contraseña provisional (cambio obligatorio y caducidad de 24 h; por
  definir); tabla `auth_session` (hash del refresco, `family_id`, `replaced_by`, caducidad,
  revocación) y `auth_token` (hash, tipo, usuario, caducidad, fecha de uso), ambas con `tenant_id` y
  RLS; funciones `SECURITY DEFINER` acotadas para login con bloqueo y para consulta por token sin
  contexto de empresa; escritura del contador de fallos fuera de la transacción que hace rollback.
  Incluye **H10** de `docs/e0-cierre.md`: UPDATE por columnas (o funciones acotadas) para
  `password_hash`, `roles`, `active` y bloqueo en `app_user`, y `REVOKE TEMP ... FROM PUBLIC`.
  Actualiza `docs/db/er.md`.
- Dependencias: T01 (puntos 2, 6 y 7).
- Tests primero: **sí.** Seguridad y aislamiento: tests de migración y de RLS como `aeris_app`
  (nada se lee ni se escribe en otra empresa; las funciones devuelven solo lo necesario).
- Terminado cuando: `alembic upgrade head` y la bajada en local funcionan; tests de aislamiento
  nuevos en verde sin omitidos; `aeris_app` no puede actualizar `password_hash`, `roles` ni el
  bloqueo salvo por la vía prevista; `er.md` actualizado.

**T05 · Migración de ajustes, última sincronización y credenciales** · db-security
- Qué: comprobar qué existe ya en la 0001 y añadir lo que falte: ajuste de empresa «Aprobación
  automática» (`tenant`, «ajustes»), dato para la **fecha de última sincronización por técnico**
  (decidido en el ADR, punto 5, dentro del alcance de E1; el origen del dato, p. ej. derivarlo de
  `sync_operation`, no está definido: duda D6), y restricciones de `credential` (tipo gases / RITE,
  categoría «cualquier carga» / «carga inferior a 3 kg», caducidad). Solo se diseña el esquema; **no
  se interpreta aquí el matiz de herméticos** (ver T18).
- Dependencias: T01, T04.
- Tests primero: **sí.** Aislamiento y restricciones de datos de credenciales (RLS, valores
  válidos).
- Terminado cuando: migración nueva aplicada y con tests de aislamiento en verde; `er.md`
  actualizado; lista de cambios entregada a backend-dev.

**T06 · Auditoría operativa** · backend-dev
- Qué: servicio de escritura en `audit_log` (`tenant_id, user_id, timestamp_utc, entity, entity_id,
  action_type, delta_payload`) reutilizable por el resto de tareas, con tipos de acción para auth
  (fallo, bloqueo, desbloqueo, invitación, recuperación, contraseña provisional, desactivación) y
  gestión (usuario, empresa, credencial). Sin contraseñas, hashes ni tokens en `delta_payload`.
- Dependencias: T04.
- Tests primero: **sí.** Auditoría y privacidad de datos: la app no puede hacer UPDATE ni DELETE
  sobre `audit_log`; el payload no contiene secretos; la entrada es de la empresa del usuario.
- Terminado cuando: tests en verde, incluido aislamiento; ningún dato sensible en el payload
  (test que lo busca).

**T07 · Hash de contraseñas (Argon2id)** · backend-dev
- Qué: servicio de hash y verificación, política (mínimo 10 caracteres), parámetros por variable de
  entorno, re-hash al login si los parámetros cambian (punto 3). Nunca se registra la contraseña
  ni su hash.
- Dependencias: T03 aprobada, T01 (punto 3).
- Tests primero: **sí.** Seguridad.
- Terminado cuando: tests de longitud mínima, verificación, re-hash y de que nada sensible llega a
  los logs; parámetros medidos en el servidor real y anotados.

**T08 · Token de acceso y verificador real** · backend-dev
- Qué: emisión y verificación del token de acceso (15 min, cookie httpOnly/Secure/SameSite=Lax)
  con el claim `tenant_id`; sustituye a `verify_token_tenant` (hoy 401 siempre). Roles y estado
  `active` leídos de la BD en cada petición (recomendación del punto 1). Clave solo por variable de
  entorno.
- Dependencias: T03, T04, T01 (punto 1).
- Tests primero: **sí.** Es el cimiento del aislamiento entre empresas: el `tenant_id` sale solo del
  token; uno en el cuerpo o en una cabecera se ignora; sin token no se lee nada; token caducado,
  manipulado o de usuario desactivado da 401.
- Terminado cuando: los tests de `test_tenancy_http.py` pasan con el verificador real, sin
  `dependency_overrides` en los de aislamiento nuevos; cookies con los atributos correctos (test).

**T09 · Login, bloqueo e intentos** · backend-dev
- Qué: `POST /api/v1/auth/login` con `login_lookup`; bloqueo al 5.º fallo durante 15 min y
  desbloqueo automático; límite por IP en la ruta de login (punto 6); misma respuesta para email
  inexistente, contraseña errónea y cuenta bloqueada; contador que sobrevive al rollback; auditoría
  de fallo, bloqueo y desbloqueo; aviso por email al bloquearse (propuesta del ADR, a confirmar).
- Dependencias: T04, T07, T08, T01 (punto 6).
- Tests primero: **sí.** Seguridad crítica.
- Terminado cuando: tests 6 del ADR («Pruebas previstas en E1») en verde, incluido que el límite por
  IP no bloquea cuentas ajenas y que un usuario desactivado no puede autenticarse para nada; medida
  de diferencias de tiempo email existente / inexistente anotada para T24.

**T10 · Refresco, sesión diaria y cierre de sesión** · backend-dev
- Qué: `POST /auth/refresh` (rotativo, hash en `auth_session`, detección de reutilización que
  revoca la familia) y `POST /auth/logout`. Caducidad a las 23:59 de Europe/Madrid guardada en UTC,
  incluidos los cambios de hora. Revocación inmediata al desactivar (la acción de desactivar está
  en T16).
- Dependencias: T04, T08, T01 (punto 2).
- Tests primero: **sí.** Seguridad.
- Terminado cuando: tests 5, 8 (parte de sesión) y 9 del ADR en verde, con el reloj simulado en los
  días de cambio de hora; la rotación no prolonga la sesión más allá de las 23:59.

**T11 · CSRF de doble envío** · backend-dev
- Qué: protección en todas las peticiones que modifican datos; las de lectura no la exigen.
- Dependencias: T08.
- Tests primero: **sí.** Seguridad.
- Terminado cuando: test 7 del ADR en verde (sin token o con uno distinto, rechazo).

**T12 · Invitación y recuperación de contraseña** · backend-dev
- Qué: `POST /auth/invite/accept`, `POST /auth/password/forgot`, `POST /auth/password/reset` y la
  emisión de invitaciones (la acción «invitar» la usa T16). Tokens de un solo uso, solo su hash en
  BD, invitación 72 h y recuperación 1 h; uno nuevo invalida los anteriores del mismo tipo y
  usuario; el token viaja en el cuerpo de un POST, nunca en la ruta ni en la query (**H2** de
  `docs/e0-cierre.md`; el log de acceso no debe contenerlo, con test); respuesta idéntica exista o
  no el email, con el trabajo en segundo plano; emails por Mailpit en local, textos por idioma en
  catálogos; rechazo, sin revelar nada, de invitar un email que ya pertenece a otra empresa (texto
  por definir, punto 7).
- Dependencias: T04, T06, T07, T01 (punto 7).
- Tests primero: **sí.** Seguridad.
- Terminado cuando: tests 3 y 4 del ADR en verde; test de que el token no aparece en el log de
  acceso; correo recibido en Mailpit en es y en en.

**T13 · Desbloqueo por el administrador** · backend-dev
- Qué: el administrador envía el enlace de recuperación o asigna una **contraseña provisional**
  (cambio obligatorio en el siguiente login, caduca en 24 h, auditada sin guardar la contraseña).
  Los endpoints no figuran en la lista de ejemplo de la Definición §8 (duda D4).
- Dependencias: T09, T12.
- Tests primero: **sí.** Seguridad y auditoría.
- Terminado cuando: test 6 del ADR (parte del administrador) en verde; solo el Administrador puede
  hacerlo; aislamiento entre empresas por endpoint; la provisional caducada se rechaza.

**T14 · Alta interna de empresa** · backend-dev
- Qué: alta de la empresa y de su primer Administrador por Aeris (Definición §9: «script o pantalla
  interna»; no hay registro autoservicio). Qué forma toma (script de línea de comandos o pantalla
  interna) no está decidido: duda D3. El primer Administrador recibe invitación (T12).
- Dependencias: T04, T07, T12.
- Tests primero: **sí.** Tenancy: crea un `tenant` aislado y un único Administrador; no se puede
  invocar sin credenciales internas; el email duplicado se rechaza.
- Terminado cuando: se crea una empresa de prueba con datos ficticios, el Administrador acepta la
  invitación e inicia sesión, y no ve nada de otra empresa (test de aislamiento).

**T15 · Permisos por rol y matriz parametrizada** · backend-dev
- Qué: dependencia de FastAPI para exigir roles (Administrador, Gerente, Técnico y la combinación
  Gerente+Técnico) comprobada en el servidor; test parametrizado de endpoint × rol que se amplía
  con cada endpoint nuevo, según la tabla de permisos de la Definición §6.
- Dependencias: T08.
- Tests primero: **sí.** Permisos.
- Terminado cuando: la matriz cubre todos los endpoints de E1 y cada combinación de roles; un rol
  sin permiso recibe 403; los roles salen de la BD, no del token.

**T16 · API de usuarios y desactivación** · backend-dev
- Qué: `GET /users`, `POST /users` (invitar), `PATCH /users/{id}` (nombre, roles, idioma, unidad
  de presión, activar o desactivar). Desactivar revoca las sesiones y no borra. Devuelve la
  **fecha de última sincronización** de cada técnico y avisa, en la respuesta de desactivar, si es
  antigua (el umbral de «antigua» no está definido: duda D6). Listados paginados. Solo el
  Administrador gestiona usuarios.
- Dependencias: T06, T10, T15 (y T05 para la última sync).
- Tests primero: **sí.** Permisos y aislamiento.
- Terminado cuando: tests de aislamiento (la empresa A no lista ni modifica usuarios de la B),
  matriz de permisos, test 8 del ADR (revocación inmediata) y auditoría de cada cambio en verde.

**T17 · API de empresa y aprobación automática** · backend-dev
- Qué: `GET /tenant` y `PATCH /tenant` (nombre, CIF, ajustes), incluido el ajuste «Aprobación
  automática». El `tenant_id` sale solo de la sesión, nunca de la ruta.
- Dependencias: T05, T06, T15.
- Tests primero: **sí.** Permisos y aislamiento (el ajuste condiciona quién aprueba, regla de
  dominio del CLAUDE.md §8).
- Terminado cuando: solo el Administrador modifica; test de aislamiento; cambio auditado con el
  valor anterior y el nuevo; la matriz de permisos incluye `/tenant`.

**T18 · Credenciales del técnico (certificado de gases y carné RITE)** · backend-dev
- **BLOQUEO: no empieza hasta que la fundadora verifique el matiz de los sistemas herméticos en el
  certificado de menos de 3 kg (RD 115/2017).** Es un requisito previo de E1 en el plan (sección 3
  y tabla de pendientes de la sección 5; responsable: la fundadora), en el Maestro (IE-8, «antes de
  E1») y en la Definición (pendientes, E1). Hasta que lo resuelva, la regla vigente es «solo el
  límite de 3 kg». Es una dependencia bloqueante de esta tarea; no se avanza por suposición.
- Qué: `POST /users/{id}/credentials` y lectura de credenciales. Dos credenciales separadas:
  certificado de gases (número, categoría «cualquier carga» / «carga inferior a 3 kg», caducidad) y
  carné RITE (opcional). El número no se edita en la OT; las erratas las corrige solo el
  Administrador en el perfil, con auditoría. Aviso a 30 días de la caducidad (Definición §6). El
  **bloqueo de asignación** (T3, T4, T5) pertenece a E3; aquí solo se guarda y expone la categoría.
- Dependencias: T05, T06, T15 y el **bloqueo** anterior.
- Tests primero: **sí.** Permisos, auditoría, aislamiento y regla de dominio.
- Terminado cuando: tests de aislamiento y de permisos en verde (el técnico no edita sus propias
  credenciales), corrección auditada, y el tratamiento del matiz de herméticos escrito con la
  decisión de la fundadora (o confirmada la regla de solo 3 kg), con test.

**T19 · Contrato OpenAPI y cliente generado** · backend-dev
- Qué: revisar que todos los endpoints de E1 estén documentados (resúmenes, errores, cookies y
  CSRF), exportar el OpenAPI y regenerar el cliente.
- Dependencias: T09 a T18.
- Tests primero: no. Es documentación y código generado; lo verifica la comprobación de CI
  (`pnpm api-client && git diff --exit-code`).
- Terminado cuando: `pnpm api-client` sin diferencias; `pnpm --filter @aeris/api-client typecheck`
  en verde.

**T20 · Web: cómo llama el navegador a la API** · frontend-dev
- Qué: implementar lo que decida el punto 4 (recomendación: `rewrites` de Next a mismo origen; si
  `API_URL` se lee al compilar, ruta proxy en tiempo de ejecución, regla 12). Manejo de cookies y
  del token CSRF en el cliente generado; el Service Worker no guarda en caché las rutas de auth.
  Nada de tokens en `localStorage`.
- Dependencias: T01 (punto 4), T19.
- Tests primero: **sí.** Seguridad: el cliente nunca expone tokens, envía el CSRF y no cachea auth.
- Terminado cuando: un login contra la API local funciona desde el navegador sin CORS ni URLs en el
  código; `typecheck`, `lint` y `test` de la web en verde; comprobado el comportamiento de
  `standalone` anotado.

**T21 · Web: login, recuperación y aceptar invitación** · frontend-dev
- Qué: pantalla de login con logo A, «He olvidado la contraseña», fijar contraseña desde la
  invitación (token en el fragmento `#`, enviado en el cuerpo de un POST), cambio obligatorio de
  contraseña provisional. React Hook Form + Zod generados; es / en; mensajes con la identidad
  verbal; la misma respuesta ante credenciales erróneas o cuenta bloqueada.
- Dependencias: T20.
- Tests primero: **sí** para lo que toca a sesión y tokens (el token del fragmento no llega a la
  URL de peticiones ni a `Referer`); el resto de la maquetación, no (se comprueba con Testing
  Library y a 360 px).
- Terminado cuando: flujos completos probados contra la API local y Mailpit; 360 px y escritorio;
  foco visible y objetivos táctiles de 44 px; textos solo en catálogos.

**T22 · Web: «Personas», credenciales y ajustes de empresa** · frontend-dev
- Qué: menú «Personas» / «People» con el botón «Invitar a una persona» / «Invite someone»; lista
  paginada con última sincronización; editar roles; desactivar con el aviso de última sincronización
  antigua; desbloquear (T13); credenciales del técnico (T18, cuando se desbloquee); ajustes de
  empresa con «Aprobación automática».
- Dependencias: T20, T16, T17 (y T18 para la parte de credenciales).
- Tests primero: **no** para la maquetación; **sí** para la lógica de ocultar acciones por rol (el
  permiso real lo comprueba el servidor, T15).
- Terminado cuando: funciona a 360 px y en escritorio; se oculta lo que el rol no puede usar; textos
  en catálogos; sin tipos de la API escritos a mano.

**T23 · Web: guardas de ruta por rol y versión responsive del gerente** · frontend-dev
- Qué: guardas de ruta por rol (rutas por rol en una sola app), redirección a login con sesión
  caducada, versión responsive del gerente.
- Dependencias: T21, T22.
- Tests primero: **sí** para las guardas (un técnico no entra en las rutas del gerente); la parte
  responsive, no (revisión visual en 360 / 768 / 1024 px).
- Terminado cuando: tests de guardas en verde; revisado en los tres puntos de corte; WCAG 2.2 AA en
  las pantallas nuevas.

**T24 · Revisión de seguridad básica de E1** · db-security
- Qué: revisión del cierre (plan, E1): RLS de las tablas nuevas, funciones `SECURITY DEFINER`,
  cookies y cabeceras, H2 y H10 resueltas, diferencias de tiempo del login, que no haya secretos ni
  tokens en logs, RGPD de lo que guarda auth. Resultado en un documento de cierre equivalente a
  `docs/e0-cierre.md`.
- Dependencias: T02 a T23.
- Tests primero: no. Es una revisión; los hallazgos que requieran código llevan su test.
- Terminado cuando: lista de hallazgos clasificados con su etapa; ninguno bloqueante abierto.

**T25 · Cierre de E1** · fundadora + equipo
- Qué: demo de 20 minutos a la fundadora y al técnico experto (plan, sección 4); ejecución de los 12
  puntos de «Pruebas previstas en E1» del ADR; actualizar el ADR 0004 con lo confirmado
  (**solo si la fundadora lo indica**) y el plan; etiqueta de versión de la etapa.
- Dependencias: T24.
- Tests primero: no.
- Terminado cuando: tests de aislamiento y permisos en verde en el CI, demo hecha y etiqueta creada
  por la fundadora.

## 2. Dependencias y orden sugerido

Orden habitual del CLAUDE.md §12: `db-security` (modelo) → `backend-dev` (API) → `frontend-dev`
(pantallas) → `db-security` (revisión).

1. **Primero, en paralelo:** T01 (decisiones, fundadora) y T02 (`/health`, no depende de nada).
   T18 queda parada hasta que se resuelva su bloqueo, que es independiente del resto.
2. **Tras T01:** T03 (propuesta de dependencias) y T04 (migración de auth); luego T05.
3. **Núcleo de auth (backend-dev):** T06 → T07 → T08 → (T09, T10, T11 en cualquier orden) → T12 →
   T13. T14 (alta de empresa) puede ir en cuanto exista T12.
4. **Gestión (backend-dev):** T15 → T16 y T17 → T18 (cuando se levante el bloqueo) → T19.
5. **Front:** T20 → T21 → T22 → T23. T21 puede empezar con T09–T12 ya en la API; T22 espera a T16,
   T17 y, para credenciales, a T18.
6. **Cierre:** T24 → T25.

Camino crítico: T01 → T03 → T08 → T09/T10 → T12 → T16 → T19 → T20 → T22 → T24.
Si T18 sigue bloqueada al final, el resto de E1 puede cerrarse y T18 se traslada con decisión
expresa de la fundadora (no se omite en silencio).

## 3. Puntos [PARA CONFIRMAR EN E1] del ADR 0004

**Ninguno está decidido.** Cada recomendación es la del ADR o una propuesta mía razonada; se decide
en T01. Lista completa de marcadores `[PARA CONFIRMAR EN E1]` en `docs/adr/0004-autenticacion.md`
(comprobada con `grep`): línea 3 (estado), 72 (introducción de la Decisión), 75 (punto 1), 89
(punto 2), 105 (punto 3), 116 (punto 4), 173 (título del punto 6), 187 (límite por IP y
reinicio del contador), 200 (límite por IP contra bloqueo malicioso), 209 (punto 7), 232 (título
del punto 8), 245 (bloqueos con la sesión caducada) y 325 (Pendientes). Las líneas 3, 72 y 325 son
resúmenes; las decisiones reales son los ocho puntos siguientes (P1 a P8).

### P1 · Formato y duración del token de acceso (ADR, línea 75)

- Contexto: 15 min, cookie httpOnly y `tenant_id` como única fuente de la empresa están fijados.
  Falta el formato, el algoritmo, la rotación de la clave y la tolerancia de reloj.
- Opciones: (a) JWT firmado con claims mínimos (`sub`, `tenant_id`, `exp`, `jti`); (b) token
  opaco guardado en BD y consultado en cada petición.
- Recomendación: **(a)**, con clave simétrica en variable de entorno, y roles y `active` leídos de
  la BD en cada petición. Razón: los cambios de rol y las desactivaciones surten efecto sin esperar
  15 min, y el token no lleva datos personales. Coste: una consulta por petición y una librería
  JWT nueva (propuesta pendiente de aprobación, T03). Sin definir en las fuentes: algoritmo
  concreto, rotación de clave y tolerancia de reloj; hay que decidirlos también.
- Dependen: T03, T08, T10, T15, T20.

### P2 · Refresco: rotación, almacenamiento y revocación (línea 89)

- Contexto: rotativo, cookie httpOnly/Secure/SameSite=Lax, revocable; caduca a las 23:59 de
  Europe/Madrid (sesión diaria decidida el 8/11). Abierto: margen de gracia para dos refrescos casi
  simultáneos (varias pestañas, reintentos de red).
- Opciones: (a) valor opaco guardado como hash en `auth_session` con `family_id` y `replaced_by`,
  rotado en cada uso; (b) JWT de refresco sin estado.
- Recomendación: **(a)**, con detección de reutilización (revoca la familia) y `Path` limitado a las
  rutas de auth. (b) no permite revocar y choca con el requisito. Sobre el margen de gracia: no hay
  datos en las fuentes; propongo decidirlo con un valor corto (pocos segundos) o ninguno, a elegir
  por la fundadora, porque sin margen una red inestable puede cerrar sesiones.
- Dependen: T04, T10.

### P3 · Algoritmo de hash de contraseñas (línea 105)

- Contexto: Argon2id y mínimo 10 caracteres están decididos; no es una opción. Abierto: librería,
  parámetros (memoria, iteraciones, paralelismo) y política de re-hash.
- Opciones: (a) `argon2-cffi` con sus valores por defecto como punto de partida; (b) `argon2-cffi`
  con parámetros medidos en el servidor real desde el principio; (c) otra librería.
- Recomendación: **(a) y medir después** (lo propone el ADR), parámetros por variable de entorno y
  re-hash al login si cambian. Dependencia nueva: propuesta pendiente de aprobación (T03).
- Dependen: T03, T07, T09.

### P4 · Cómo llama el navegador a la API (línea 116)

- Contexto: hoy `apps/web` no tiene `rewrites` y `API_URL` es solo de servidor. El prefijo de la
  API es `/api/v1`.
- Opciones: (a) `rewrites` de Next que reenvían `/api/*` a FastAPI (mismo origen); (b) navegador
  directo a otro origen con CORS y cookies con credenciales; (c) controladores de ruta de Next
  como proxy.
- Recomendación: **(a)**: con un único origen, las cookies SameSite=Lax y el CSRF funcionan sin
  CORS. Dos cosas a verificar: si `rewrites` con `output: "standalone"` lee `API_URL` al compilar
  (si es así, ruta proxy `/api/[...path]` en tiempo de ejecución, regla 12) y si el navegador usa
  `/api/v1/*` tal cual o un prefijo propio.
- Dependen: T20, T21, T22 y, indirectamente, T11.

### P5 · Límite por IP y reinicio del contador de intentos (líneas 173, 187 y 200)

- Contexto: bloqueo de cuenta tras 5 fallos y 15 min, y las tres vías de desbloqueo, ya decididos
  (8/11). Abierto: la ventana y el límite por IP, cuándo se reinicia el contador sin login correcto,
  y el aviso por email al bloquearse (propuesta del ADR).
- Opciones: (a) por cuenta y por IP, sin Redis, en PostgreSQL; (b) solo por cuenta (permite bloqueo
  malicioso); (c) solo por IP o servicio externo.
- Recomendación: **(a) ambas** (la del ADR), contador a cero tras un login correcto. Los valores
  numéricos de ventana y límite por IP **no constan en las fuentes**: propongo que los fije la
  fundadora o que se arranque con valores conservadores medidos en el piloto, nunca inventados aquí.
  Detrás de un proxy o túnel, la IP de origen es la del proxy: hay que decidir de qué cabecera se
  lee (duda D8).
- Dependen: T04, T09, T13.

### P6 · Tokens de invitación y recuperación (línea 209)

- Contexto: un solo uso, 72 h y 1 h, solo el hash en BD, respuesta idéntica exista o no el email.
  Abiertos: consulta por token sin contexto de empresa, dónde viaja el token y el texto cuando se
  invita a un email de otra empresa.
- Opciones: consulta: (a) función `SECURITY DEFINER` acotada; (b) abrir sesión con el `tenant_id`
  de una función previa. Transporte: (a) fragmento `#` y cuerpo de un POST; (b) ruta o query.
  Email ya existente en otra empresa: rechazo con mensaje genérico (única opción coherente con el
  email único global).
- Recomendación: **(a) y (a)** (la del ADR; resuelve la H2 de la revisión de seguridad). El
  texto del mensaje de rechazo lo redactaría yo con la identidad verbal y lo apruebas tú.
- Dependen: T04, T12, T14, T21.

### P7 · Qué se bloquea con la sesión caducada y sin red (línea 245)

- Contexto: decidido que el técnico termina el parte en local y que al volver la red se pide la
  contraseña antes de sincronizar. Abierto: qué está bloqueado mientras tanto.
- Opciones: (a) bloqueo estricto de toda llamada al servidor (pull, push, descarga del informe),
  con lo local siempre disponible; (b) además permitir crear registros nuevos offline con UUID
  local, sin leer nada nuevo; (c) pedir contraseña también sin red contra un hash local.
- Recomendación: **(a)**; (b) ya es lo normal del ADR 0002 y no cambia el bloqueo del servidor; (c)
  se descarta por guardar un hash de contraseña en el móvil. Aviso: depende de la prueba en iPhone
  real. La implementación completa es de E4 (sync); en E1 solo quedaría la parte de auth (duda D7).
- Dependen: sobre todo E4; en E1, T10, T20 y T21 (qué informa el servidor al caducar).

### P8 · Confirmación global de los puntos 1 a 4 y de lo pendiente (línea 325)

- Contexto: la sección «Pendientes» del ADR repite que los puntos 1 a 4, el límite por IP, los
  tokens y lo bloqueado sin red están por confirmar.
- Opciones: (a) confirmar P1 a P7 tal cual en un solo acto; (b) confirmar uno a uno; (c) aplazar
  los de menor riesgo a mitad de E1.
- Recomendación: **(b)**, y con los P1, P2, P3 y P5 antes de empezar T07 a T10.
- Depende: T01 y, por tanto, todo el código de auth.

## 4. Pendientes de documentación relacionados (sin decidir)

- Corregir en la próxima versión de la Definición (§9, fila «PWA») la cifra «30 días con uso», ya
  sustituida por la sesión diaria. No se edita `docs/referencia/`.
- Alcance de E1 ya decidido el 8/11 (ADR, Pendientes): fecha de última sincronización por técnico
  en «Personas» y aviso al desactivar (T05, T16, T22).
- «Para revisión» de la cola de un usuario desactivado y la tablet compartida: de E4, no de E1.

## 5. Riesgos, contradicciones y dudas abiertas

### 5.1 Contradicciones señaladas (no resueltas)

- **C1 · Duración de la sesión.** Definición §9 (fila «PWA») y la decisión D19 hablan de «refresco
  válido 30 días con uso» / «sesión larga renovable»; el ADR 0004 y el CLAUDE.md §10 fijan sesión
  diaria hasta las 23:59 (decisión del 8/11). El ADR ya lo reconoce.
- **C2 · Nombre de las pantallas de personas.** La Definición (E1, Front) dice «Usuarios / Nuevo
  usuario»; el plan, el CLAUDE.md §9 y D37 dicen «Personas» / «Invitar a una persona». Este
  documento usa los segundos (los del CLAUDE.md).
- **C3 · Cuándo se verifica lo de los herméticos.** El Maestro dice «antes de E1»; el plan lo pone
  como «Requisito previo» dentro de E1 y en la tabla de pendientes «Antes de: E1». Aquí lo trato
  como bloqueo de T18, pero no está claro si debe resolverse antes de empezar E1.
- **C4 · Puntos «decididos» y «para confirmar».** El ADR lista como [DECIDIDO] el token de 15 min y
  el refresco rotativo en cookies, pero los puntos 1 y 2 llevan [PARA CONFIRMAR EN E1]. Se
  interpreta que está decidido el qué (15 min, cookies, rotativo) y abierto el cómo (formato,
  gracia, clave).
- **C5 · Endpoints.** La Definición §8 solo da ejemplos de rutas; no consta ninguno para la
  contraseña provisional, el desbloqueo por el administrador, el cambio obligatorio de contraseña,
  ni para la última sincronización. Habría que añadirlos al contrato y reflejarlos en la Definición.

### 5.2 Dudas abiertas para la fundadora

- **D1 · «Opción 4» de `/health`.** No he encontrado esa expresión en `docs/plan-desarrollo.md`,
  `docs/e0-cierre.md`, ADR 0001 ni `apps/api/README.md`; solo el pendiente «que cualquier petición
  falle rápido sin base de datos». T02 asume ese alcance. ¿Qué era la opción 4? (quizá una lista de
  opciones de una conversación que no está en el repositorio).
- **D2 · Matiz de herméticos (bloqueo de T18).** ¿Quién y cómo lo verifica (tú con el técnico
  experto, un asesor, el texto del RD 115/2017)? ¿Qué entrega esperas (nota escrita en el Maestro)?
  No lo interpreto yo.
- **D3 · Alta interna de empresa:** ¿script de línea de comandos o pantalla interna? La Definición
  admite ambas.
- **D4 · Endpoints no definidos** (C5): confirmar nombres antes de T13 y T16.
- **D5 · Roles del Administrador:** la documentación dice que Gerente y Técnico son acumulables;
  no dice si el Administrador puede acumular Técnico (la tabla de permisos habla de «Admin, si
  también es técnico»). ¿Se permite? ¿Qué pasa al desactivar al último Administrador?
- **D6 · Última sincronización:** ¿de dónde sale el dato y desde cuántos días se considera
  «antigua»? No consta.
- **D7 · Alcance en E1 de la sesión caducada sin red:** el plan de E1 no lista trabajo de PWA, y el
  ADR lo desarrolla para el técnico; ¿entra algo en E1 (pantalla de contraseña al recuperar red) o
  todo es de E4? Aquí se deja fuera de las tareas.
- **D8 · IP de origen detrás de proxy o túnel** para el límite por IP (P5).
- **D9 · Idioma del email de invitación:** el idioma de la interfaz es el del usuario, pero el
  invitado aún no ha elegido; ¿lo fija el Administrador al invitar? No consta.
- **D10 · Logo A y activos:** el plan pide «login claro con logo A»; confirmar que el archivo del
  logo está disponible en el repositorio (no lo he comprobado).
- **D11 · Proveedor de email de producción:** [PENDIENTE] (ADR 0003 y 0004); en E1 solo Mailpit.

### 5.3 Riesgos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| T01 se retrasa y bloquea T03–T13 | Alto | Decidir primero P1, P2, P3 y P5; adelantar T02 |
| T18 sigue bloqueada al cierre | Medio | Dejarla fuera con decisión expresa; el resto no depende |
| Bloqueo malicioso de cuentas | Medio | 15 min, tres vías de desbloqueo, límite por IP (P5) |
| Contador de fallos perdido por rollback | Alto | Escritura fuera de la transacción; test (T09) |
| Token en logs de acceso (H2) | Alto | Cuerpo del POST y fragmento `#`; test (T12) |
| Cambios de hora y sesión de las 23:59 | Medio | Reloj simulado en los días de cambio (T10) |
| Aislamiento roto por funciones `SECURITY DEFINER` | Alto | Devuelven lo mínimo; tests como `aeris_app`; T24 |
| Dependencias nuevas sin aprobar | Bajo | T03 antes de instalar nada |
| Presupuesto de ~27 h ajustado para 25 tareas | Medio | Estimar por tarea al confirmar; mover T23 o T18 si hace falta |
| `standalone` de Next fija `API_URL` al compilar | Medio | Ruta proxy en ejecución (P4) |

## 6. Estado del ADR 0004

El ADR 0004 **sigue en «Propuesta»** hasta que la fundadora confirme los puntos de la sección 3.
Este documento no lo modifica. Cualquier cambio de estado del ADR lo propone el equipo en T25 y lo
aprueba la fundadora.
