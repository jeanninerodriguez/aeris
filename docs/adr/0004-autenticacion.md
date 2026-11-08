# ADR 0004 · Autenticación

- **Estado:** Propuesta (con decisiones abiertas marcadas [PARA CONFIRMAR EN E1])
- **Fecha:** 2026-11-08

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

### Ya fijado en la documentación (no se reabre)

- Login con correo y contraseña (D19). Sin enlace mágico, sin código de empresa, sin Google ni
  Microsoft. Sin registro autoservicio: Aeris da de alta la empresa y su primer Administrador.
- Invitación por el Administrador con enlace de un solo uso, caduca en 72 h. Recuperación de
  contraseña con enlace de un solo uso, caduca en 1 h. Un email pertenece a una sola empresa.
- Contraseñas con Argon2id, mínimo 10 caracteres, bloqueo temporal tras 5 intentos fallidos
  (Definición §9; CLAUDE.md §10).
- Token de acceso de 15 min y refresco rotativo, ambos en cookies httpOnly, Secure, SameSite=Lax;
  CSRF de doble envío en peticiones que modifican datos. Nunca tokens ni datos personales en
  `localStorage` (CLAUDE.md §10).
- PWA: refresco válido 30 días «con uso». Sin red, la app abre con los datos locales; al sincronizar,
  si la sesión ha caducado, pide la contraseña y conserva la cola pendiente.
- Cierre de sesión: revoca el refresco y borra los datos locales, avisando antes si hay operaciones
  sin sincronizar. Desactivar un usuario revoca sus sesiones y no lo borra (auditoría).
- Límite de peticiones en auth, errores sin trazas, HTTPS, CSP y HSTS (CLAUDE.md §10).
- Roles acumulables (Gerente y Técnico) y auditoría operativa dentro del alcance de E1.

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
- `login_lookup` no devuelve esos dos campos, así que para el bloqueo hará falta una función nueva
  o una migración que la sustituya (la 0001 no se edita). Tampoco hay función de consulta por
  token de invitación o recuperación (`er.md` §5 las prevé «con permiso acotado»).
- No hay ninguna dependencia de JWT ni de Argon2 en `apps/api/pyproject.toml`; añadirlas exige
  justificarlas y proponerlas (CLAUDE.md §4).
- `apps/web/next.config.ts` no define `rewrites` y `apps/web/.env.example` solo declara `API_URL`
  (solo servidor).

## Decisión

Se adopta como base lo fijado arriba y se propone, sin darlas por cerradas, las decisiones de cada
punto abierto. Todas se confirman en E1 antes de escribir código de auth.

### 1. Formato y duración del token de acceso [PARA CONFIRMAR EN E1]

- Fijado: 15 min, en cookie httpOnly; el claim `tenant_id` es la única fuente del contexto de
  empresa (ADR 0001).
- Opciones: (a) JWT firmado con claims mínimos (`sub`, `tenant_id`, `exp`, `jti`); (b) token opaco
  guardado en base de datos y consultado en cada petición.
- **Recomendación: (a)**, firma simétrica con clave solo en variable de entorno, y los roles y el
  estado `active` leídos de la base en cada petición, no del token (roles acumulables y desactivación
  surten efecto sin esperar 15 min). Coste: una consulta por petición y la dependencia de una
  librería JWT, a proponer antes de añadirla. La duración de 15 min no se discute.
- Pendiente de documentación: algoritmo concreto, rotación de la clave de firma y tolerancia de
  reloj. No constan en las fuentes.

### 2. Refresco: rotación, almacenamiento y revocación [PARA CONFIRMAR EN E1]

- Fijado: rotativo, en cookie httpOnly/Secure/SameSite=Lax, 30 días con uso en la PWA, revocable al
  cerrar sesión o desactivar al usuario.
- Opciones: (a) valor aleatorio opaco, guardado solo como hash en `auth_session` (con `family_id`
  y `replaced_by`, como propone `er.md`), rotado en cada uso; (b) JWT de refresco sin estado en
  servidor (no permite revocar, choca con el requisito).
- **Recomendación: (a)**, con detección de reutilización (un refresco ya usado revoca toda la
  familia). Cookie con `Path` limitado a las rutas de auth.
- Abierto y no definido en las fuentes: si «30 días con uso» es una ventana deslizante o tiene un
  tope absoluto; si se admite un margen de gracia para dos refrescos casi simultáneos (varias
  pestañas, reintentos de red).

### 3. Algoritmo de hash de contraseñas [PARA CONFIRMAR EN E1]

- Fijado: **Argon2id**, mínimo 10 caracteres (Definición §9; CLAUDE.md §10). No es una opción
  abierta.
- Abierto: librería (por ejemplo `argon2-cffi`, a proponer como dependencia nueva), parámetros de
  memoria, iteraciones y paralelismo, y política de re-hash si cambian. Los valores deben medirse en
  el servidor real; no constan en las fuentes.
- **Recomendación:** los valores por defecto recomendados por la librería como punto de partida,
  medidos en E1 y guardados en configuración por entorno, con rehash al iniciar sesión si el hash
  guardado usa parámetros antiguos. Nunca se registra la contraseña ni su hash en logs.

### 4. Cómo llama el navegador a la API [PARA CONFIRMAR EN E1]

Pendiente desde T09. Hoy `apps/web` no tiene `rewrites` y `API_URL` es solo de servidor.

- Opciones: (a) `rewrites` de Next que reenvían `/api/*` a FastAPI (mismo origen, sin CORS);
  (b) navegador directo a otro origen con CORS y cookies con credenciales; (c) controladores de
  ruta de Next que hacen de proxy.
- **Recomendación: (a).** Con un único origen las cookies SameSite=Lax y el CSRF de doble envío
  funcionan sin lista de orígenes permitidos, y la API no necesita CORS. (b) obliga a configurar
  CORS con credenciales y a un origen distinto por entorno; (c) añade código propio sin ventaja.
- A verificar al implementarlo: el destino del `rewrite` debe salir de una variable de entorno
  (CLAUDE.md §7 regla 12) y con `output: "standalone"` Next puede resolverlo en tiempo de
  compilación; si es así, la imagen web dependería del entorno y hay que valorarlo. El Service Worker
  de la PWA no debe guardar en caché las rutas de auth (ADR 0002, pendiente de elegir SW).
- El prefijo ya existente es `/api/v1` (`apps/api/src/aeris/main.py`); falta decidir si el navegador
  usa `/api/v1/*` tal cual o un prefijo propio.

### 5. Sesión del técnico en la PWA sin red [PARA CONFIRMAR EN E1]

- Fijado: refresco de 30 días con uso; sin red abre con datos locales; al sincronizar con la sesión
  caducada pide la contraseña y conserva la cola; el cierre de sesión borra los datos locales tras
  avisar si hay pendientes.
- Abierto: cuánto puede trabajar el técnico sin red. El token de 15 min caduca en cualquier caso sin
  conexión, así que la pregunta real es cuánto tiempo sin conexión se permite abrir la app y
  encolar operaciones con un refresco que no se ha podido renovar. La Definición no fija un límite
  sin red distinto de los 30 días del refresco.
- **Recomendación:** al recuperar la red, el cliente intenta renovar antes de enviar la cola. Si el
  refresco ha caducado o fue revocado: no se borra nada, se pide la contraseña y la cola solo se
  envía si el usuario que entra es el mismo que la creó (si no, se conserva y se avisa; no se
  envía bajo otra cuenta). El servidor valida igualmente que el técnico sea el asignado (CLAUDE.md
  §7 regla 6; ADR 0002).
- Casos sin definir en las fuentes: usuario desactivado con operaciones en la cola (la regla 6
  habla de OT reasignada, no de usuario desactivado); si el uso sin red cuenta para renovar los 30
  días; apertura de la app tras 30 días sin red y sin sesión.
- Aviso: depende de la prueba en iPhone real, aún pendiente (ADR 0002), y de la persistencia de
  IndexedDB.

### 6. Limitación de intentos de login [PARA CONFIRMAR EN E1]

- Fijado: bloqueo temporal tras 5 intentos fallidos y límite de peticiones en auth. **No fijado:**
  duración del bloqueo, cuándo se reinicia el contador y qué se limita por IP.
- Opciones: (a) contador por cuenta en `app_user` (`failed_login_count`, `locked_until`, ya
  previstos en `er.md`) más límite por IP en PostgreSQL o en memoria del proceso; (b) solo límite por
  IP; (c) servicio externo o Redis (CLAUDE.md §4: solo si el volumen lo justifica).
- **Recomendación: (a) sin Redis.** Duración del bloqueo y ventana por IP a fijar en E1; propuesta
  inicial, 15 min, sujeta a confirmar. Contador a cero tras un login correcto.
- Requisitos técnicos: el contador se escribe fuera de la transacción que se deshace en un fallo (si
  no, el rollback lo borra), y la actualización necesita un camino sin contexto de empresa (función
  `SECURITY DEFINER` acotada, o abrir sesión de empresa con el `tenant_id` que devuelve el
  `login_lookup`). La respuesta al usuario es la misma si el email no existe, la contraseña falla o la
  cuenta está bloqueada (`docs/db/decisiones-modelo.md`: no revelar si el email existe). Cada fallo y
  bloqueo se audita sin guardar la contraseña.

## Alternativas descartadas

Solo las que constan en la documentación (Definición §9):

- Enlace mágico: falla sin cobertura y depende del correo en el móvil.
- Código de empresa e inicio con Google o Microsoft: fuera del MVP.
- Registro autoservicio: fuera del MVP; el alta la hace Aeris.
- Tokens o datos personales en `localStorage`: prohibido por CLAUDE.md §10.

Las alternativas de los seis puntos abiertos están en cada apartado de la Decisión.

## Consecuencias

- **Mejora:** el aislamiento no depende de la autenticación: la RLS (ADR 0001) falla cerrada si el
  token no aporta empresa. `login_lookup` es la única lectura de `app_user` sin contexto y devuelve
  solo cuatro columnas.
- **Se complica:** el bloqueo por cuenta permite que un tercero bloquee a un usuario legítimo
  fallando a propósito; mitigación posible, el límite por IP, sin elegir. El login por correo con
  `login_lookup` puede dejar diferencias de tiempo entre email existente y no existente; a medir en
  la revisión de seguridad de E1.
- **Deuda y riesgo:** el verificador de token real, el login y los cuatro cambios de esquema (columnas
  de bloqueo, `auth_session`, `auth_token`, funciones de consulta) llegan en E1 con migraciones
  nuevas. Hasta entonces hay que mantener `dependency_overrides` en los tests y la ruta de
  auth no existe.
- **Pruebas exigidas por el plan (E1):** aislamiento por API y por SQL con RLS, matriz de permisos
  parametrizada, caducidad de enlaces de invitación y recuperación. Se añade lo propio de este ADR:
  rotación y reutilización del refresco, bloqueo a los 5 intentos y desactivación con revocación.

## Pendientes

- **[PARA CONFIRMAR EN E1]** Los seis puntos de la Decisión.
- **[PENDIENTE]** Duración del bloqueo tras 5 intentos y política de reinicio (no está en las
  fuentes).
- **[PENDIENTE]** Si el uso sin red renueva los 30 días del refresco (no está en las fuentes).
- **[PENDIENTE]** Prueba en iPhone real antes del cierre de E4 (ADR 0002), que condiciona el punto 5.
- **[PENDIENTE]** Proveedor de email de producción para invitaciones y recuperación (ADR 0003);
  en local, Mailpit.
- **[PENDIENTE]** Revisión de seguridad básica de db-security al cierre de E1 (plan, E1).
- **[PENDIENTE] E1 · H2 y H10 de la revisión T18** (`docs/e0-cierre.md`, sección 1): H2, que el token
  de invitación o recuperación no viaje en la ruta ni en la query y no acabe en el log de acceso;
  H10, UPDATE por columnas (o funciones acotadas) para `password_hash`, `roles` y bloqueo en
  `app_user`.
