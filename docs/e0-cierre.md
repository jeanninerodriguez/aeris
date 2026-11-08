# Aeris · Cierre de E0

Versión 0.1 · 08/11/2026 · Fuentes: `docs/e0-tareas.md` (T18), ADR 0001 y ADR 0004, informe de
`db-security` del 8/11/2026.

Estado: **en curso**. La revisión de seguridad (T18) está hecha; falta la medición, la demo y la
etiqueta de versión.

## 1. Revisión de seguridad (T18), 8/11/2026

Revisión de db-security **en solo lectura**: sin editar archivos, sin instalar nada y sin git ni
Docker que cambien estado. Los pendientes ya anotados en el [ADR 0001](adr/0001-aislamiento-rls.md) y
el [ADR 0004](adr/0004-autenticacion.md) no se repiten como hallazgos.

**Resultado:** ningún hallazgo bloquea el cierre de E0. Hay 2 hallazgos para cerrar E1, 6 para cerrar
E7 y 3 menores. Las correcciones están **propuestas y sin aplicar**.

### 1.1 Hallazgos y etapa en que se cierran

| Nº | Etapa | Hallazgo | Archivo y línea | Corrección propuesta |
|---|---|---|---|---|
| H1 | **E1** (lo primero, en la migración 0002, antes de crear funciones) | Las funciones futuras nacerán ejecutables por PUBLIC. Hoy se hace `REVOKE ... FROM PUBLIC` función a función y no hay `ALTER DEFAULT PRIVILEGES`; E1 añade funciones `SECURITY DEFINER` y un REVOKE olvidado las dejaría abiertas. | `apps/api/migrations/versions/0001_initial.py:75-77` y `269-270` | Migración nueva con `ALTER DEFAULT PRIVILEGES FOR ROLE aeris_owner IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC`. Test en `tests/test_migrations.py` que recorra `pg_proc` y falle si una función de `public` tiene EXECUTE para PUBLIC. Cada función `SECURITY DEFINER` nueva, con `search_path` fijo y `GRANT` explícito. |
| H2 | **E1** | El log de acceso registra la ruta completa. Si el token de invitación o recuperación viaja en la ruta (o un email), acabaría en los logs. | `apps/api/src/aeris/middleware.py:51` | Que el token viaje en el cuerpo del POST, no en la ruta ni en la query. Complemento o alternativa: registrar la plantilla de ruta (`request.scope["route"].path`). Añadir un test. |
| H10 | **E1** | `aeris_app` tiene UPDATE sobre todas las columnas de `app_user` (`password_hash`, `roles`, `active`); la RLS limita por empresa, no por columna. Además `provision_roles.py` no hace `REVOKE TEMP ON DATABASE ... FROM PUBLIC`. | `apps/api/migrations/versions/0001_initial.py:217-218`; `apps/api/scripts/provision_roles.py` | UPDATE por columnas, o cambios de hash, rol y bloqueo solo mediante funciones acotadas. Revocar `TEMP` a PUBLIC. |
| H3 | **E7** | Nada impide arrancar producción con las contraseñas `dev-only`. Aceptable en local y en CI (valores ficticios, puertos en 127.0.0.1); el riesgo es copiar `.env.example` a un entorno desplegado. | `.env.example:7,15,16,21-22,38,40,56`; `.github/workflows/ci.yml:19-24,52`; `apps/api/scripts/provision_roles.py:40`; `apps/api/src/aeris/config.py:24,35,38` | Rechazar contraseñas que empiecen por `dev-only` o midan menos de 24 caracteres cuando `APP_ENV` no sea local. En producción, secretos generados en el gestor del hosting. |
| H4 | **E7** | Contenedores de API y web sin endurecimiento adicional. Ya corren como usuario `aeris` (uid 10001). | `infra/docker-compose.yml:70-125` | `read_only`, `cap_drop: [ALL]` y `security_opt: [no-new-privileges:true]` en el perfil `stack` y en el despliegue de E7. Uvicorn con `--no-server-header`. |
| H5 | **E7** | Imágenes base y herramientas por etiqueta, no por digest. Las etiquetas son de versión exacta: riesgo bajo. | `apps/api/Dockerfile:5,7,27`; `apps/web/Dockerfile:57,83`; `infra/docker-compose.yml:7,27,49` | Fijar por `@sha256:` al preparar el despliegue. |
| H6 | **E7** | Documentación OpenAPI abierta y sin cabeceras de seguridad. Faltan CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, CORS, límite de peticiones y `Secure` en cookies (previstos en CLAUDE.md §10). | `apps/api/src/aeris/main.py:17`; `apps/web/next.config.ts` (sin `headers()`) | Desactivar `/docs`, `/redoc` y `/openapi.json` en producción con una variable de entorno. Cabeceras en Next o en el proxy. El límite de peticiones en auth ya consta en el ADR 0004. |
| H7 | **E7** | Sin análisis automático de dependencias ni de secretos: no hay `.github/dependabot.yml` ni pasos de auditoría o escaneo en el CI. | `.github/workflows/ci.yml` (ausencia) | Dependabot o Renovate para actions, pip, npm y Docker. En el CI, `pip-audit`, `pnpm audit` y un escaneo de secretos (gitleaks), con sus acciones fijadas por SHA. |
| H8 | **E7** | `aeris_owner` es dueño de las tablas y puede hacer `ALTER TABLE ... DISABLE ROW LEVEL SECURITY` o `DROP POLICY`: si se filtran sus credenciales se podría manipular la auditoría. | `apps/api/migrations/versions/0001_initial.py:233-251` | En producción, credenciales de `aeris_owner` solo durante el paso de migración (el servicio `migrate` ya las aísla de la API). Valorar `log_statement=ddl` y copias cifradas e inmutables. |
| H11 | **E7** | Detalles menores. `/health` expone `version` (inocuo; decisión de producto). `provision_roles.py` envía `PASSWORD '<literal>'` en el SQL: con `log_statement=ddl` quedaría en el log del servidor (en local no aplica). `health.py:57` registra `exc_info` de la excepción de BD, solo en el log del servidor y sin contraseña (aceptable). | `apps/api/src/aeris/health.py:57,59`; `apps/api/scripts/provision_roles.py:31-35` | Decidir si se oculta `version` en producción. Evitar la contraseña literal en el SQL o no activar `log_statement=ddl` con ella. |
| H9 | **Cerrado** | `.env` local con permisos 644 (solo en esta máquina, fuera de Git, con valores `dev-only`). | `.env` | Corregido por la fundadora el 8/11/2026 (`chmod 600 .env`). |

**Decisión sobre dependencias:** los rangos `>=` de `apps/api/pyproject.toml` (por ejemplo
`sqlalchemy>=2`) se **aceptan** mientras exista `uv.lock` y se use `--frozen`. Un
`uv lock --upgrade` puede subir versiones sin aviso: solo se hace de forma deliberada.

### 1.2 Revisado sin hallazgos

- **Secretos en el repositorio:**
  - `.env` no se versionó nunca: en todo el historial solo aparecen `.env.example` y
    `apps/web/.env.example`. Está ignorado (`.gitignore:2`).
  - Sin credenciales, claves PEM, AKIA ni `ghp_` fuera de los valores ficticios de `.env.example`, el
    CI y la documentación.
  - No hay imágenes (salvo tres iconos PNG de prototipo), CSV, XLSX, SQL ni volcados.
  - «Fotos referencia» no está en el repositorio y figura en `.gitignore` y `.dockerignore`.
  - Los emails de prueba son `@a.test` y `@b.test`.
  - Los tests generan las contraseñas de los roles con `secrets.token_urlsafe`.
- **Roles y RLS** (lectura de `0001_initial.py` y `provision_roles.py`):
  - Los tres roles son NOSUPERUSER y NOBYPASSRLS; la migración se niega a correr como superusuario o
    con roles con BYPASSRLS (líneas 22-44).
  - `aeris_app` no es propietario de nada; se revoca CREATE sobre `public`.
  - ENABLE y FORCE RLS en las 6 tablas, con USING y WITH CHECK.
  - `audit_log` y `sync_operation` solo tienen SELECT e INSERT.
  - Las claves foráneas compuestas `(tenant_id, user_id)` impiden referencias entre empresas.
  - `login_lookup`: SECURITY DEFINER, dueño `aeris_auth`, `search_path = pg_catalog, pg_temp`,
    EXECUTE revocado a PUBLIC y concedido solo a `aeris_app` (líneas 256-272); `aeris_auth` solo tiene
    SELECT de cinco columnas.
  - CONNECT revocado a PUBLIC. `app.tenant_id` sale de `set_config(..., true)` con parámetro enlazado
    (`tenancy.py:54`) y falla cerrado.
- **Docker Compose y Dockerfiles** (solo lectura de los archivos):
  - Todos los puertos publicados van a `127.0.0.1`.
  - La API recibe solo las credenciales de `aeris_app` y `migrate` solo las de `aeris_owner`; nunca el
    superusuario.
  - `.dockerignore` excluye `.env`, `.env.*`, `.git`, `docs`, `prototypes` y volúmenes.
  - API y web corren sin root, con multietapa. Las migraciones no corren al arrancar.
- **CI:** `permissions: contents: read`; todas las acciones fijadas por SHA de 40 caracteres con la
  versión en comentario; sin secretos, solo valores ficticios; los PR de forks no reciben secretos.
- **Dependencias:** `package.json` con versiones exactas; `pnpm-workspace.yaml` con
  `allowBuilds: false` para `@parcel/watcher`, `@swc/core`, `esbuild` y `unrs-resolver`; lockfiles con
  integridad (`pnpm-lock.yaml`, 585 entradas; `uv.lock`, 940 hashes); el CI usa `--frozen-lockfile` y
  `--frozen`.
- **API:** `/health` devuelve solo `status`, `database` y `version`; errores genéricos y los 422 no
  devuelven el valor recibido; los logs no incluyen cuerpo, cabeceras ni email; `X-Request-ID` se
  valida con una expresión regular.

### 1.3 Lo que no se pudo comprobar

- **Docker** no tiene integración en esta distro WSL: no se pudo hacer `docker compose config` ni
  `ps`, ni inspeccionar usuarios, puertos o salud de los contenedores. Lo dicho de Compose y
  Dockerfiles sale solo de leer los archivos. El usuario no root de `garage` y `mailpit` (imágenes de
  terceros) no consta en el repositorio.
- **Pruebas:** no se ejecutaron los tests, así que RLS y roles no se verificaron en vivo; se basa en
  la lectura de la migración y en lo que declara el ADR 0001.
- **Vulnerabilidades conocidas y SHA de las acciones:** requieren red; no se comprobó que los SHA
  correspondan a las etiquetas oficiales.
- **Valores del `.env`:** solo se vieron los nombres de variable; no se confirmó que coincidan con
  `.env.example`.
- **`prototypes/`:** no se revisó a fondo.

### 1.4 Pendientes ya anotados en otros ADR

No se repiten aquí: verificador de token real, login, bloqueo y límite de intentos, fallo rápido sin
BD, borrado de `rls_probe`, rendimiento de RLS y copias ([ADR 0001](adr/0001-aislamiento-rls.md),
[ADR 0004](adr/0004-autenticacion.md)).

## 2. Medición de E0

_Se rellena el 9/11/2026._
