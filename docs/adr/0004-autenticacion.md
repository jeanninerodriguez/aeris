# ADR 0004 · Autenticación

- **Estado:** Aceptado el 01/12/2026 en lo que usa V0: la sesión opaca única (puntos 1 y 2) y las
  decisiones marcadas [DECIDIDO]. Las marcadas [PARA CONFIRMAR EN E1] siguen abiertas para E1.
- **Fecha:** 2026-11-08 (completado el 2026-11-09: puntos 7 y 8, sección de pruebas y etiquetas «Decidido»;
  actualizado el 2026-11-10 con la sesión opaca única, puntos 1 y 2)

## Contexto

Aeris es multiempresa y el técnico trabaja a veces sin cobertura. El login real llega en E1
(`docs/plan-desarrollo.md`, E1): hoy el verificador de token responde 401 siempre y los tests lo
sustituyen. Este ADR separa lo que ya está fijado en la documentación, lo que ya existe en el código
y lo que sigue abierto. No resuelve nada de lo abierto: propone una opción para que la fundadora
confirme al empezar E1.

**Fuentes.** Definición del Aplicativo v1.4, sección 9 (flujo, implementación y multiempresa) y lista
de endpoints en la sección 8 (`POST /auth/login`, `/auth/refresh`, `/auth/logout`,
`/auth/invite/accept`, `/auth/password/forgot`, `/auth/password/reset`); CLAUDE.md §7 (regla 1) y
§10; ADR 0001 (aislamiento) y ADR 0002 (sincronización).

### Decidido (no se reabre)

- **[DECIDIDO]** Login con correo y contraseña (D19). Sin enlace mágico, sin código de empresa, sin Google ni
  Microsoft. Sin registro autoservicio: Aeris da de alta la empresa y su primer Administrador.
- **[DECIDIDO]** Invitación por el Administrador con enlace de un solo uso, caduca en 72 h. Recuperación de
  contraseña con enlace de un solo uso, caduca en 1 h. Un email pertenece a una sola empresa.
- **[DECIDIDO]** Contraseñas con Argon2id, mínimo 10 caracteres, bloqueo temporal tras 5 intentos fallidos
  (Definición §9; CLAUDE.md §10). Las vías de desbloqueo se decidieron el 8/11/2026 (punto 6).
- **[DECIDIDO]** ~~Token de acceso de 15 min y refresco rotativo, ambos en cookies httpOnly, Secure,
  SameSite=Lax~~ **Sustituido el 10/11/2026 por la sesión opaca única (puntos 1 y 2).** Se mantiene:
  CSRF de doble envío en peticiones que modifican datos. Nunca tokens ni datos personales en
  `localStorage` (CLAUDE.md §10).
- **[DECIDIDO]** PWA: sin red, la app abre con los datos locales; al sincronizar, si la sesión ha caducado, pide la
  contraseña y conserva la cola pendiente. **La Definición §9 dice además «refresco válido 30 días con
  uso»: esa cifra la sustituye la sesión diaria [DECIDIDO 8/11/2026] (punto 5); desde el 10/11/2026 ya
  no hay refresco (puntos 1 y 2).**
- **[DECIDIDO]** Cierre de sesión: revoca la sesión y borra los datos locales, avisando antes si hay operaciones
  sin sincronizar (no se puede cerrar sesión con operaciones pendientes sin aviso). Desactivar un
  usuario revoca sus sesiones y no lo borra (auditoría).
- **[DECIDIDO]** Límite de peticiones en auth, errores sin trazas, HTTPS, CSP y HSTS (CLAUDE.md §10).
- **[DECIDIDO]** Roles acumulables (Administrador, Gerente, Técnico) y auditoría operativa dentro del
  alcance de E1. La matriz de permisos se prueba en E1 como test parametrizado.
- **[DECIDIDO]** El `tenant_id` de la sesión sale siempre del token, nunca del cliente;
  `SET LOCAL app.tenant_id` por transacción (ya implementado en `get_tenant_session`; ADR 0001).

### Ya existe en el repositorio (verificado, solo lectura)

| Hecho | Dónde | Estado |
|---|---|---|
| Email único global sin distinguir mayúsculas: `CREATE UNIQUE INDEX app_user_email_lower_key ON app_user (lower(email))` | `apps/api/migrations/versions/0001_initial.py:117` | Coincide |
| `login_lookup(p_email text)`: `SECURITY DEFINER`, `SET search_path = pg_catalog, pg_temp`, creada como `aeris_auth`; devuelve `id, tenant_id, password_hash, active`; `EXECUTE` revocado a PUBLIC y concedido a `aeris_app` | `apps/api/migrations/versions/0001_initial.py:256-272` | Coincide con el ADR 0001 |
| `aeris_auth` (NOLOGIN) solo tiene `SELECT (id, tenant_id, email, password_hash, active)` sobre `app_user` y la política `auth_lookup` | `apps/api/migrations/versions/0001_initial.py:221-253` | Coincide |
| `get_tenant_session` fija `app.tenant_id` con `set_config(..., true)` desde `get_tenant_id`, que sale de `verify_token_tenant`; sin commit hace rollback | `apps/api/src/aeris/tenancy.py:23-40` | Coincide; `verify_token_tenant` siempre da 401 hasta E1 |
| Pruebas de `login_lookup` (cuatro columnas, sin mayúsculas, no ejecutable por PUBLIC) | `apps/api/tests/test_tenant_isolation.py:186-203` | Existen |
| `password_hash` anulable (usuario invitado sin contraseña) | `apps/api/migrations/versions/0001_initial.py`, tabla `app_user` | Coincide |

**Diferencias y huecos detectados:**

- `app_user` **no** tiene aún `failed_login_count` ni `locked_until`, y no existen `auth_session` ni
  `auth_token`. Están propuestas en `docs/db/er.md` (§5 y líneas 218-219) y la migración 0001 las
  excluye a propósito (P02). Llegan con una migración nueva de E1; la 0001 no se edita.
- *Estado a 8/11/2026, antes de S1:* `app_user` no tenía `failed_login_count` ni `locked_until`, no
  existían `auth_session` ni `auth_token`, y `login_lookup` no devolvía los campos de bloqueo. **Desde
  S1 las migraciones 0002 y 0003 aportan** `failed_login_count`, `locked_until`, `auth_session` y las
  funciones de BD (`docs/db/er.md` §2.2, §5 y §6). Sigue sin existir `auth_token` ni función de
  consulta por token de invitación o recuperación (`er.md` §5).
- Con la sesión opaca no hace falta librería JWT. La dependencia de Argon2 sigue sujeta a
  CLAUDE.md §4 (justificarla y proponerla).
- `apps/web/next.config.ts` no define `rewrites`; la llamada del navegador a la API la hace el proxy
  en ejecución del punto 4. `apps/web/.env.example` solo declara `API_URL` (solo servidor).

## Decisión

Se adopta como base lo fijado arriba. Los puntos 5 y 6 los decidió la fundadora el 8/11/2026, con
validación de campo del técnico experto (máximo un día sin señal; una sesión diaria sirve de cierre de
jornada) y están marcados [DECIDIDO 8/11/2026]. Los puntos 1 y 2 los decidió la fundadora el 10/11/2026
(sesión opaca única, sin JWT ni refresco). Los puntos 3, 4, 7 y 8 siguen siendo propuestas. Todo lo
marcado [PARA CONFIRMAR EN E1] se confirma antes de cerrar el ADR.

### 1. Formato del token de acceso [DECIDIDO 10/11/2026]

**Sesión opaca única guardada en BD (`auth_session`, solo el hash SHA-256 del token), cookie
httpOnly/Secure/SameSite=Lax con caducidad a las 23:59 Europe/Madrid, sin JWT ni refresco — decisión de
la fundadora del 10/11/2026.**

- Sustituye al token de acceso de 15 min en JWT recomendado antes (opción (a)) y a su renovación con
  refresco. Se descartan el JWT y su clave de firma, el algoritmo, la rotación de clave y la tolerancia
  de reloj que dependían de él.
- El valor del token son 32 bytes aleatorios; en la BD solo se guarda su SHA-256 (hex).
  `tenant_id` sale de la fila de sesión que resuelve la BD, nunca del cliente (ADR 0001). Roles y
  estado `active` se leen de la base en cada petición, así que desactivar a un usuario o cambiar roles
  surte efecto de inmediato.
- La caducidad la calcula la API (23:59 Europe/Madrid, guardada en UTC, incluidos los cambios de hora)
  y la BD la limita: `create_session` rechaza un `expires_at` que no esté en (now(), now() + 24 h]
  (migración 0003).

### 2. Refresco: rotación, almacenamiento y revocación [DECIDIDO 10/11/2026: no hay refresco]

- **Sustituido el 10/11/2026 por el punto 1:** no existe refresco ni rotación. La sesión es única, no
  se prolonga y caduca a las 23:59 (punto 5, decidido el 8/11/2026, que se mantiene). `auth_session`
  no lleva `family_id`, `replaced_by` ni `device_id`.
- Revocación: el cierre de sesión marca `revoked_at` (`revoke_session`). Desactivar al usuario deja de
  resolver su sesión, porque `resolve_session` exige `active`.
- Quedan sin objeto las preguntas sobre detección de reutilización de refresco y margen de gracia
  entre dos refrescos simultáneos.

### 3. Algoritmo de hash de contraseñas [PARA CONFIRMAR EN E1]

- Fijado: **Argon2id**, mínimo 10 caracteres (Definición §9; CLAUDE.md §10). No es una opción
  abierta.
- Abierto: librería (por ejemplo `argon2-cffi`, a proponer como dependencia nueva), parámetros de
  memoria, iteraciones y paralelismo, y política de re-hash si cambian. Los valores deben medirse en
  el servidor real; no constan en las fuentes.
- **Recomendación:** los valores por defecto recomendados por la librería como punto de partida,
  medidos en E1 y guardados en configuración por entorno, con rehash al iniciar sesión si el hash
  guardado usa parámetros antiguos. Nunca se registra la contraseña ni su hash en logs.

### 4. Cómo llama el navegador a la API [DECIDIDO: proxy en ejecución; sin confirmar por la fundadora]

- Opciones: (a) `rewrites` de Next que reenvían `/api/*` a FastAPI (mismo origen, sin CORS);
  (b) navegador directo a otro origen con CORS y cookies con credenciales; (c) controlador de ruta de
  Next que hace de proxy en ejecución.
- **Adoptado: (c), el proxy en ejecución `/api/[...path]`, en lugar de `rewrites`.** Los destinos de
  `rewrites` se fijan al compilar (`routes-manifest.json`) y el Dockerfile compila sin `API_URL`, que
  llega al arrancar (CLAUDE.md §7, regla 12). Se mantiene el mismo origen: las cookies SameSite=Lax y
  el CSRF de doble envío funcionan sin CORS.
- Condiciones del proxy: destino fijo leído de `API_URL` en cada petición; solo rutas bajo `/api/`
  (rechaza segmentos `.` y `..`); `Cookie` y `Set-Cookie` pasan intactas; límite de tiempo (15 s en
  `apps/web/src/app/api/[...path]/route.ts`) y límite de tamaño del cuerpo. **Aviso:** a 10/11/2026 el
  handler tiene el límite de tiempo pero no un límite de tamaño de cuerpo (lee `arrayBuffer()` entero);
  queda **[PENDIENTE]** para frontend-dev.
- El prefijo de la API es `/api/v1` (`apps/api/src/aeris/main.py`). El Service Worker de la PWA no debe
  guardar en caché las rutas de auth (ADR 0002, pendiente de elegir SW).

### 5. Sesión del técnico en la PWA sin red [DECIDIDO 8/11/2026]

Decisión de la fundadora, con validación de campo del técnico experto: el técnico indica un máximo de
un día sin señal y que una sesión diaria sirve de cierre de jornada.

- **Sesión diaria:** caduca a las 23:59 (Europe/Madrid). El técnico entra con red al empezar la
  jornada. **Sustituye a los «30 días con uso»** de la Definición §9.
- **Si caduca sin señal:** el técnico sigue trabajando y todo queda en la cola. Al recuperar la red,
  la app pide la contraseña **antes de sincronizar**. **La cola nunca se borra.**
- **Tablet compartida:** permitida, con la sesión del técnico principal.
- **Cierre de sesión:** no se puede cerrar sesión con operaciones pendientes sin aviso (ya fijado en
  la Definición §9).
- **Usuario desactivado con operaciones en la cola** [DECIDIDO 8/11/2026]: el servidor las acepta
  **solo cuando llegan por la vía de recuperación** de abajo, no porque el usuario desactivado se
  autentique, y las marca para revisión del gerente; no se descartan. Completa la regla 6 de
  CLAUDE.md §7, que solo hablaba de OT reasignada. El servidor sigue validando la asignación de la OT
  (ADR 0002).
- **Un usuario desactivado no puede autenticarse para nada** [DECIDIDO 8/11/2026], tampoco con un
  login restringido «solo para sincronizar». Alternativa descartada: reabre el acceso a alguien que ya
  no está en la empresa.
- **Recuperación de la cola de un usuario desactivado** [DECIDIDO 8/11/2026], solo por dos vías:
  1. **Antes de desactivar:** el proceso de desvinculación incluye comprobar que ha sincronizado. La
     pantalla de desactivar avisa si su última sincronización es antigua.
  2. **En un dispositivo de la empresa:** un gerente o administrador de la misma empresa inicia
     sesión y la cola se sube marcada para revisión. Cada operación conserva su **autor original** y
     **quién la subió**.
- **Riesgo aceptado** [DECIDIDO 8/11/2026]: un móvil personal que no se sincronizó antes de la baja
  no es recuperable; lo mitiga el proceso de desvinculación.
- **Cambio de usuario en un dispositivo** [DECIDIDO 8/11/2026]: solo con la cola vacía, salvo la
  recuperación anterior. En la tablet compartida solo inicia sesión el técnico principal.
- **Fecha de última sincronización por técnico en «Personas»** [DECIDIDO 8/11/2026]: entra en el
  alcance de E1 (la pantalla de desactivar la usa para avisar).
- Aviso: depende de la prueba en iPhone real, aún pendiente (ADR 0002), y de la persistencia de
  IndexedDB.
- **Sin definir (en Pendientes):** cómo se marca y se muestra «para revisión» (diseño de la
  sincronización en E4, ADR 0002), y cómo se atribuye en la auditoría el trabajo hecho en una tablet
  compartida (solo inicia sesión el técnico principal).

### 6. Bloqueo y limitación de intentos de login (e) [DECIDIDO 8/11/2026 el bloqueo; PARA CONFIRMAR EN E1 el límite por IP]

- Fijado: bloqueo temporal tras 5 intentos fallidos y límite de peticiones en auth.
- **[DECIDIDO 8/11/2026] Tres vías de desbloqueo** (decisión de la fundadora, con validación del
  técnico experto):
  1. **Recuperación por email:** enlace de un solo uso, caduca en 1 h.
  2. **El administrador:** envía el enlace de recuperación o, como alternativa, asigna una
     **contraseña provisional** con cambio obligatorio en el siguiente login, caducidad de 24 h y
     registro en la auditoría.
  3. **Desbloqueo automático a los 15 min.**
- Opciones para el contador: (a) contador por cuenta en `app_user` (`failed_login_count`,
  `locked_until`, ya previstos en `er.md`) más límite por IP en PostgreSQL o en memoria del proceso;
  (b) solo límite por IP; (c) servicio externo o Redis (CLAUDE.md §4: solo si el volumen lo justifica).
- **Recomendación: (a) sin Redis.** `locked_until` = 15 min desde el quinto fallo. Contador a cero tras
  un login correcto (propuesta). **[PARA CONFIRMAR EN E1]** la ventana y el límite por IP, y cuándo
  se reinicia el contador sin login correcto: no constan en las fuentes.
- La contraseña provisional exige marcar el cambio obligatorio y su caducidad (campos por definir en
  E1) y que el cambio y la asignación queden auditados sin guardar la contraseña.
- Requisitos técnicos: el contador se escribe fuera de la transacción que se deshace en un fallo (si
  no, el rollback lo borra), y la actualización necesita un camino sin contexto de empresa (función
  `SECURITY DEFINER` acotada, o abrir sesión de empresa con el `tenant_id` que devuelve el
  `login_lookup`). La respuesta al usuario es la misma si el email no existe, la contraseña falla o la
  cuenta está bloqueada (`docs/db/decisiones-modelo.md`: no revelar si el email existe). Cada fallo,
  bloqueo y desbloqueo se audita sin guardar la contraseña.
- **Bloqueo malicioso** (un tercero falla a propósito para dejar fuera a un usuario legítimo). Es un
  riesgo inherente al bloqueo por cuenta; se acota con: (1) bloqueo corto y automático (15 min); (2)
  las tres vías de desbloqueo, incluida la recuperación por email, que no exige estar autenticado; (3)
  [PARA CONFIRMAR EN E1] límite por IP en la ruta de login, de modo que un solo origen no pueda
  bloquear muchas cuentas; (4) el bloqueo no cierra una sesión ya abierta ni impide sincronizar la
  cola de un técnico que ya está autenticado; (5) aviso por email al usuario al bloquearse (propuesta,
  sin revelar nada a quien falla) y cada bloqueo auditado. Con IP y cuenta a la vez, ninguna de las dos
  basta por sí sola para bloquear una cuenta ajena de forma sostenida.
- **Persistencia del fallo de login (verificado en `apps/api/src/aeris/auth/store.py`):** PostgreSQL no
  tiene transacciones autónomas, así que `record_login_failure` y `reset_login_counter` se llaman cada
  una con su propia conexión/transacción y hacen commit antes de volver; si no, el rollback de la
  petición borraría el contador.
- **[PENDIENTE antes de E8] Límite de peticiones por IP en `/auth/login`** (MEDIA-1 de la revisión):
  sin él, un tercero puede dirigir el bloqueo contra una cuenta concreta y gastar CPU y memoria de
  Argon2. Va ligado al punto 5 de arriba (P5) y a D8: `X-Forwarded-For` solo se acepta de un proxy de
  confianza.
- **Resumen de opciones (e):** por cuenta (protege contra adivinar una contraseña, pero permite
  bloqueo malicioso), por IP (no bloquea cuentas, pero un atacante con muchas IP sigue probando) o
  ambos. **Recomendación: ambos**, sin Redis; duración 15 min por cuenta.

### 7. Tokens de invitación y de recuperación (f) [PARA CONFIRMAR EN E1]

- **Decidido** (Definición §9): enlace de un solo uso; la invitación caduca en 72 h y la recuperación
  en 1 h.
- Propuesta de base, sin opciones reales: valor aleatorio de alta entropía generado en el servidor;
  en la BD se guarda **solo su hash** (`auth_token`, prevista en `er.md`), con tipo, usuario,
  caducidad y fecha de uso; el valor en claro solo viaja en el email. Un solo uso: se marca como
  usado en la misma transacción que cambia la contraseña. Solicitar uno nuevo invalida los anteriores
  del mismo tipo y usuario.
- **Respuesta idéntica** exista o no el email: `/auth/password/forgot` devuelve siempre el mismo
  mensaje y el mismo código; el envío y el trabajo real van en segundo plano para que el tiempo de
  respuesta no delate si el email está dado de alta. Un token inválido, caducado o usado da la misma
  respuesta genérica.
- Abierto, con opciones:
  - **Consulta por token sin contexto de empresa:** (a) función `SECURITY DEFINER` acotada, como
    `login_lookup`; (b) abrir sesión de empresa con el `tenant_id` devuelto por una función previa.
    **Recomendación: (a)**, que devuelva solo lo necesario.
  - **Dónde viaja el token:** (a) en el fragmento de la URL (`#`) y se envía en el cuerpo de un POST;
    (b) en la ruta o la query. **Recomendación: (a)** (no llega al log de acceso ni a `Referer`); es
    la H2 de la revisión T18.
  - **Invitación a un email que ya pertenece a otra empresa:** el email es único global, así que se
    rechaza sin revelar a quién pertenece. Texto del mensaje, por definir en E1.

### 8. PWA con la sesión caducada y sin red (g) [DECIDIDO 8/11/2026 lo esencial; PARA CONFIRMAR EN E1 los bloqueos]

Desarrolla el punto 5 y es coherente con el [ADR 0002](0002-sincronizacion-offline.md): el trabajo de
campo vive en el dispositivo y la cola nunca se borra.

- **Sesión diaria:** caduca a las 23:59 de Europe/Madrid. Sin señal la app trabaja con la sesión
  local, sin llamar al servidor. (Hasta el 10/11/2026 el texto hablaba de un token de acceso de 15 min.)
- **Si la sesión caduca durante una intervención sin cobertura** [DECIDIDO 8/11/2026]: el técnico
  puede **terminar el parte en local** (checklist, mediciones, fotos y firma). La caducidad no cierra la
  app ni borra nada: datos, fotos comprimidas y cola permanecen en IndexedDB.
- **Al volver la red:** la app **pide la contraseña antes de sincronizar**; con ella se abre sesión
  nueva y entonces se envía la cola en orden, con sus `op_id`. La cola no se pierde aunque se cierre la
  app o se reinicie el móvil. Si el usuario no entra, la cola sigue intacta.
- **Mientras la sesión está caducada** [PARA CONFIRMAR EN E1]:
  - Siempre disponible: abrir la app, ver las OT ya descargadas y editar los datos de campo de las
    suyas, firmar y guardar en local.
  - Bloqueado: `GET /sync/pull` (bajar OT nuevas o cambios), `POST /sync/push`, descargar el
    Informe de intervención, ver datos del servidor no descargados y cambiar de usuario o cerrar sesión
    sin aviso (con la cola no vacía).
  - Opciones: (a) lo anterior, bloqueo estricto de toda llamada al servidor; (b) permitir además
    **crear** registros nuevos offline con UUID local (que ya es lo normal en el ADR 0002) pero no
    leer nada nuevo; (c) pedir contraseña también sin red para desbloquear la app (valida contra un
    hash local, y obliga a guardarlo en el dispositivo). **Recomendación: (a) con lo ya permitido
    arriba**; (c) se descarta por guardar un hash de contraseña en el móvil.
  - El aviso al técnico, con la identidad verbal (p. ej. «Sin conexión. Los datos se guardan en el
    móvil y se envían al recuperar la señal»), añade que tendrá que escribir la contraseña al
    recuperar la señal.
- **Servidor al recibir la cola:** valida la asignación de la OT como siempre (regla 6 de CLAUDE.md §7).
  Si el usuario fue desactivado, se aplica el punto 5 (solo por la vía de recuperación).
- Depende de la prueba en iPhone real (ADR 0002) y de la persistencia de IndexedDB.

## Alternativas descartadas

Solo las que constan en la documentación (Definición §9):

- Enlace mágico: falla sin cobertura y depende del correo en el móvil.
- Código de empresa e inicio con Google o Microsoft: fuera del MVP.
- Registro autoservicio: fuera del MVP; el alta la hace Aeris.
- Tokens o datos personales en `localStorage`: prohibido por CLAUDE.md §10.

Las alternativas de los puntos abiertos están en cada apartado de la Decisión.

## Consecuencias

- **Mejora:** el aislamiento no depende de la autenticación: la RLS (ADR 0001) falla cerrada si el
  token no aporta empresa. `login_lookup` es la única lectura de `app_user` sin contexto y devuelve
  solo cuatro columnas.
- **Se complica:** el bloqueo por cuenta permite que un tercero bloquee a un usuario legítimo
  fallando a propósito; queda acotado por el desbloqueo automático a los 15 min y por las vías de
  desbloqueo; el límite por IP, sin elegir. El login por correo con
  `login_lookup` puede dejar diferencias de tiempo entre email existente y no existente; a medir en
  la revisión de seguridad de E1.
- **Deuda y riesgo:** `auth_token` y las funciones de consulta por token de invitación y recuperación
  siguen pendientes de migración en E1. Login, sesión opaca, bloqueo y funciones de BD llegaron con
  S1 (migraciones 0002 y 0003).
- **Riesgo aceptado [10/11/2026]:** las funciones `SECURITY DEFINER` (`create_session`, `login_lookup`,
  etc.) aceptan identificadores del llamante cuando no hay `app.tenant_id` fijado (`app_tenant_id()` es
  NULL). Un `aeris_app` comprometido podría acuñar una sesión de 24 h para un usuario activo. La
  defensa es no tener inyección (consultas parametrizadas) y el tope de 24 h de `create_session`
  (migración 0003).
- **Pruebas:** ver la sección «Pruebas previstas en E1».

## Pruebas previstas en E1

Todas se escriben antes o junto con el código de auth y deben estar en verde en el CI.

1. **Aislamiento entre empresas:** por API y por SQL como `aeris_app`; un `tenant_id` en el cuerpo o
   la cabecera se ignora; sin token no se lee nada.
2. **Matriz de permisos por rol:** test parametrizado de endpoint × rol (Administrador, Gerente,
   Técnico y las combinaciones Gerente+Técnico); nadie aprueba sus propias OT salvo el ajuste de empresa.
3. **Caducidad de enlaces:** invitación a las 72 h y recuperación a 1 h (rechazados), un solo uso (el
   segundo uso falla), y un enlace nuevo invalida el anterior.
4. **Respuesta idéntica** de `/auth/password/forgot` (código, cuerpo y orden de tiempo) exista o no
   el email.
5. ~~Rotación del refresco~~ (sustituida el 10/11/2026: no hay refresco). **Sesión opaca:** token
   inválido, caducado o revocado no resuelve sesión; `create_session` rechaza un `expires_at` fuera de
   (now(), now() + 24 h].
6. **Bloqueo por intentos:** bloqueo al 5.º fallo, desbloqueo automático a los 15 min, por enlace
   y por el administrador (con contraseña provisional de 24 h y cambio obligatorio), misma respuesta
   para email inexistente, contraseña errónea y cuenta bloqueada; el contador se conserva aunque la
   transacción haga rollback; el límite por IP no bloquea cuentas ajenas.
7. **CSRF:** una petición que modifica datos sin el token de doble envío, o con uno distinto, se
   rechaza; las de lectura no lo exigen.
8. **Revocación al desactivar un usuario:** la sesión deja de valer de inmediato; el
   usuario no se borra y la auditoría se conserva.
9. **Caducidad de la sesión diaria, con red:** a las 23:59 de Europe/Madrid la sesión caduca,
   incluidos los días de cambio de hora.
10. **Caducidad de la sesión diaria, sin red:** el técnico termina el parte en local (checklist,
    mediciones, fotos, firma) sin perder nada; al recuperar la red se pide la contraseña antes de
    sincronizar y la cola llega completa y sin duplicados; mientras tanto el pull y el push están
    bloqueados.
11. **Cola de un usuario desactivado:** solo se acepta por la vía de recuperación y se guarda con su
    autor original y quien la subió.
12. **Cookies y cabeceras:** httpOnly, Secure y SameSite=Lax; ningún token en `localStorage`; errores
    sin trazas.

## Pendientes

- **[PARA CONFIRMAR EN E1]** Los puntos 3 y 4 de la Decisión (hash y proxy del navegador a la API),
  el límite por IP del punto 6 (ver el pendiente siguiente), los tokens de invitación y recuperación
  (punto 7) y lo bloqueado con la sesión caducada y sin red (punto 8).
- **[PENDIENTE]** Prueba en iPhone real antes del cierre de E4 (ADR 0002), que condiciona el punto 5.
- **[PENDIENTE]** Proveedor de email de producción para invitaciones y recuperación (ADR 0003);
  en local, Mailpit.
- **[PENDIENTE]** Revisión de seguridad básica de db-security al cierre de E1 (plan, E1).
- **[PENDIENTE] E1 · H2 y H10 de la revisión T18** (`docs/e0-cierre.md`, sección 1): H2, que el token
  de invitación o recuperación no viaje en la ruta ni en la query y no acabe en el log de acceso;
  H10, UPDATE por columnas (o funciones acotadas) para `password_hash`, `roles` y bloqueo en
  `app_user`.
- **[PENDIENTE] Técnico auxiliar en la OT:** comprobar el alcance en la Definición antes de E3; si
  no está, [BACKLOG]. Afecta a la tablet compartida (punto 5).
- **[PENDIENTE antes de E8] Límite de peticiones por IP en `/auth/login`** (MEDIA-1): ver punto 6,
  ligado a P5 y a D8.
- **Proxy web → API:** implementado en S1 el límite de tiempo (`API_PROXY_TIMEOUT_MS`, 15 s por defecto) y de tamaño de `/api/[...path]` (`API_PROXY_MAX_REQUEST_BYTES`, 1 MB por defecto; `API_PROXY_MAX_RESPONSE_BYTES`, 10 MB por defecto) (punto 4).
- **[PENDIENTE] Corregir en la Definición del Aplicativo v1.4 (§9) cuando este ADR pase a «Aceptado»:**
  menciona token de acceso de 15 min y refresco rotativo (flujo e implementación), y `POST
  /auth/refresh` en la lista de endpoints de §8; la decisión del 10/11/2026 los sustituye por la
  sesión opaca única. No se edita ahora (`docs/referencia/` es referencia).
- **[PENDIENTE] Corregir en la próxima versión de la Definición del Aplicativo** (§9, fila «PWA»):
  dice «refresco válido 30 días con uso: el técnico no tiene que volver a entrar cada día», que
  contradice la sesión diaria decidida el 8/11/2026. No se edita porque `docs/referencia/` es
  documentación de referencia.
- **[DECIDIDO 8/11/2026] Alcance de E1:** fecha de última sincronización por técnico en «Personas» y
  aviso en la pantalla de desactivar si es antigua.
- **[PENDIENTE] «Para revisión»:** cómo se marca y se muestra (campo, pantalla del gerente), y cómo se
  registran autor original y quién subió la cola. Para el diseño de la sincronización en E4
  (ADR 0002); posible ajuste de la regla 6 y del ADR 0002.
- **[PENDIENTE] Tablet compartida:** cómo se atribuye en la auditoría el trabajo de un técnico
  auxiliar, que no inicia sesión (ver «Técnico auxiliar en la OT»).
