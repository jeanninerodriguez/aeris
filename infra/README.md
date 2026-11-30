# infra

Docker Compose local (PostgreSQL, almacenamiento S3, bandeja de correo y, con el perfil `stack`, la API y la web) y scripts de apoyo. Los volúmenes
locales no se versionan. **Todo lo de este directorio es solo para desarrollo local.**

## Servicios

| Servicio | Imagen | URL local |
|---|---|---|
| PostgreSQL 17 | `postgres:17.6-alpine` | `127.0.0.1:5432` |
| Garage (API S3) | `dxflrs/garage:v2.5.0` | `http://127.0.0.1:3900` |
| Garage (API de administración) | igual | `http://127.0.0.1:3903` (`/health` sin token) |
| Mailpit (SMTP) | `axllent/mailpit:v1.32.0` | `127.0.0.1:1025` |
| Mailpit (bandeja web) | igual | `http://127.0.0.1:8025` |

Todos los puertos se publican solo en `127.0.0.1`. Garage no tiene consola web. Los volúmenes con
nombre son `aeris_postgres_data`, `aeris_garage_meta` y `aeris_garage_data`. Mailpit no tiene
volumen. Los puertos de Mailpit son `MAILPIT_SMTP_PORT` y `MAILPIT_WEB_PORT` (por defecto 1025 y
8025; `SMTP_PORT` es solo de la aplicación).

## Arranque

Desde la raíz del repositorio:

```bash
cp -n .env.example .env     # solo la primera vez; no sobrescribe si ya existe; .env está ignorado por git
docker compose --env-file .env -f infra/docker-compose.yml up -d
infra/scripts/init-storage.sh   # layout, bucket aeris-dev privado, clave de desarrollo y CORS
docker compose --env-file .env -f infra/docker-compose.yml ps   # los servicios «healthy»
```

Antes del `up`, sustituye en tu `.env` cada `cambia-esto` por un valor propio; los comentarios de
[`.env.example`](../.env.example) explican cómo generarlos.

`init-storage.sh` es idempotente: se puede ejecutar cuantas veces haga falta. Hay que lanzarlo una
vez tras crear los volúmenes (primer arranque o tras `down -v`).

Siempre con `--env-file .env -f infra/docker-compose.yml`: sin `--env-file`, Compose no encuentra el
`.env` de la raíz y un `up` recrearía los contenedores con variables vacías.

## Parada y reinicio

```bash
docker compose --env-file .env -f infra/docker-compose.yml stop       # pausa sin borrar nada (lo habitual)
docker compose --env-file .env -f infra/docker-compose.yml start      # reanuda lo pausado
docker compose --env-file .env -f infra/docker-compose.yml restart    # reinicia ambos servicios
docker compose --env-file .env -f infra/docker-compose.yml logs --tail 50 postgres   # o garage
docker compose --env-file .env -f infra/docker-compose.yml down       # quita los contenedores, conserva los datos
docker compose --env-file .env -f infra/docker-compose.yml down -v    # borra también los volúmenes
```

**`down -v` borra los datos** (PostgreSQL y Garage) y no se usa sin decisión de la fundadora. Tras un
`down -v` hay que repetir `infra/scripts/init-storage.sh` y `provision_roles.py`.

## Conectar con PostgreSQL

```bash
docker compose --env-file .env -f infra/docker-compose.yml exec postgres psql -U aeris_dev -d aeris
# o, con psql instalado en tu máquina:
psql -h 127.0.0.1 -p 5432 -U aeris_dev -d aeris   # pide la contraseña
```

La contraseña es la `POSTGRES_PASSWORD` de tu `.env` (ver [`.env.example`](../.env.example)).

`aeris_dev` es el superusuario de arranque del contenedor (`POSTGRES_USER`). **Solo sirve para
aprovisionar los roles**: un superusuario se salta RLS, así que ni la API ni Alembic lo usan.

## Roles de la base de datos y migraciones (T05)

| Rol | Uso | Atributos |
|---|---|---|
| `aeris_dev` | solo `provision_roles.py` | superusuario del contenedor |
| `aeris_owner` | Alembic; propietario del esquema y de las tablas | sin superusuario ni BYPASSRLS |
| `aeris_app` | la API; no es propietario de nada | sin superusuario ni BYPASSRLS |
| `aeris_auth` | propietario de `login_lookup` y del resto de funciones de autenticación; sin login | sin BYPASSRLS |

Las contraseñas (`AERIS_OWNER_PASSWORD`, `AERIS_APP_PASSWORD`) las defines en tu `.env`;
[`.env.example`](../.env.example) solo indica las variables. Tras arrancar PostgreSQL, desde
`apps/api`:

```bash
uv run python scripts/provision_roles.py   # idempotente; repítelo tras un `down -v` y en una BD ya provisionada
uv run alembic upgrade head                # como aeris_owner
uv run alembic downgrade base              # deshace la 0001 (solo en desarrollo)
```

`provision_roles.py` también ejecuta `REVOKE TEMPORARY ON DATABASE … FROM PUBLIC` (además de
`REVOKE CONNECT`): nadie crea tablas temporales, porque las funciones de login fijan
`search_path = pg_catalog, pg_temp`. **Una base de datos ya provisionada debe volver a ejecutar el
script** (es idempotente) para que el cambio le llegue.

Si falta el aprovisionamiento, la API no conecta y `test_health` se omite con un mensaje que lo indica.
Para dar de alta una empresa a mano como `aeris_owner` hay que fijar antes `app.tenant_id` con el UUID
de la empresa nueva (`SELECT set_config('app.tenant_id', '<uuid>', true)` en la misma transacción).

## API en contenedor (perfil `stack`, T14)

La API tiene su imagen (`apps/api/Dockerfile`: `python:3.14-slim`, multi-stage con uv y
`uv sync --frozen`, usuario sin root `aeris` uid 10001, sin uv ni compiladores en la imagen final,
uvicorn en el 8000). El contexto de build es la raíz; `.dockerignore` excluye `.env*`, `.git`,
`node_modules`, `.venv`, `prototypes/`, `docs/` y «Fotos referencia».

El servicio `api` solo existe con el perfil `stack`: un `up -d` sin perfil no lo toca. Conecta a
PostgreSQL por la red de Compose (`postgres:5432`) como `aeris_app` y solo recibe `POSTGRES_DB`,
`AERIS_APP_*` y `API_LOG_LEVEL`. Puerto publicado solo en `127.0.0.1:${API_PORT}` (8000 por
defecto). Healthcheck contra `/api/v1/health`: 200 con PostgreSQL arriba, 503 si cae.

```bash
# Imagen y arranque sin tocar postgres, garage ni mailpit (PostgreSQL ya debe estar sano)
docker compose --env-file .env -f infra/docker-compose.yml --profile stack build api
docker compose --env-file .env -f infra/docker-compose.yml --profile stack up -d --no-deps api
curl -i http://127.0.0.1:8000/api/v1/health

# Migraciones: NO se ejecutan al arrancar. Comando aparte, como aeris_owner (idempotente)
docker compose --env-file .env -f infra/docker-compose.yml --profile migrate run --rm migrate
docker compose --env-file .env -f infra/docker-compose.yml --profile migrate run --rm migrate alembic current

# Parar solo la API
docker compose --env-file .env -f infra/docker-compose.yml --profile stack stop api
```

Los roles (`provision_roles.py`) se siguen creando desde el anfitrión, con `uv run` en `apps/api`.
Si PostgreSQL se para con `stop`, la API responde 503 (como máximo en 2 s, `HEALTH_DB_TIMEOUT_S`) y
vuelve a 200 al reanudarlo, sin reiniciarla.

## Web en contenedor (perfil `stack`, T16)

La web tiene su imagen (`apps/web/Dockerfile`: `node:24.22.1-trixie-slim`, multi-etapa, pnpm por
corepack con `--frozen-lockfile`, salida `standalone` de Next, usuario sin root `aeris` uid 10001).
Incluye `packages/tokens` y `packages/api-client` del workspace; no copia `.env`, `.env.local` ni
`node_modules` del anfitrión. El build descarga las tipografías de Google Fonts y pnpm, así que
necesita red; al ejecutarse no llama a Google.

El servicio `web` solo existe con el perfil `stack` y espera a que la API esté sana. `API_URL` vale
`http://api:8000` (red de Compose) y es solo de servidor (sin `NEXT_PUBLIC_`): no llega al
navegador. Puerto publicado solo en `127.0.0.1:${WEB_PORT}` (3000 por defecto, el mismo que
`pnpm dev`: no se usan a la vez). El healthcheck consulta `/`, que no depende de la API.

```bash
docker compose --env-file .env -f infra/docker-compose.yml --profile stack build web
docker compose --env-file .env -f infra/docker-compose.yml --profile stack up -d --no-deps web
curl -s http://127.0.0.1:3000/status      # «Disponible» con la API y PostgreSQL arriba
docker compose --env-file .env -f infra/docker-compose.yml --profile stack stop web
```

Estados de `/status`: con `stop postgres` muestra «Con problemas» (la API responde 503) y con
`stop api` «Sin conexión con la API»; al reanudar vuelve a «Disponible».

Para abrirla en un móvil (solo datos ficticios), un túnel rápido de Cloudflare, parado con Ctrl+C:

```bash
~/.local/bin/cloudflared tunnel --url http://localhost:3000   # abre https://….trycloudflare.com/status
```

## Almacenamiento S3 (Garage)

- Endpoint `http://127.0.0.1:3900`, región `garage`, estilo de ruta (`path`), firma SigV4.
- Bucket `aeris-dev`, privado: solo se accede con URLs firmadas o con la clave de desarrollo.
- Credenciales y origen CORS (`http://localhost:3000`) en `.env` (`S3_*`). Las credenciales las
  generas tú siguiendo [`.env.example`](../.env.example); son solo para local.
- CORS: Garage compara las cabeceras sin ignorar mayúsculas; las reglas usan minúsculas
  (`content-type`, `x-amz-*`), que es como las envía el navegador.

### Decisión: Garage y no MinIO

El 26/10/2026 la imagen oficial de MinIO no se puede descargar (`minio/minio` en Docker Hub:
«pull access denied»; `quay.io/minio/minio`: `no such manifest` / `401`, también con tags antiguos).
No se usan imágenes de terceros sin procedencia clara. La fundadora decidió usar **Garage** con
la imagen oficial `dxflrs/garage` y tag fijo. Es **solo para desarrollo local**. Decisión de la
fundadora del 2/11/2026: «todo en local (PostgreSQL, Garage y Mailpit) hasta antes de E8; producción
pendiente, coste cero y configuración solo por entorno». Detalle en
[`docs/adr/0005-almacenamiento-local.md`](../docs/adr/0005-almacenamiento-local.md).

## Correo (Mailpit)

Bandeja de correo solo para desarrollo: recibe por SMTP y **no envía nada fuera**. Los mensajes
viven en el contenedor y se pierden al recrearlo. Se puede levantar solo, sin tocar PostgreSQL ni
Garage:

```bash
docker compose --env-file .env -f infra/docker-compose.yml up -d mailpit
```

- Bandeja: `http://127.0.0.1:8025`. SMTP desde el host: `127.0.0.1:1025` (`SMTP_HOST=127.0.0.1`).
- Desde un contenedor unido a la red de Compose (`aeris_default`): `SMTP_HOST=mailpit`, puerto 1025.
- Sin cifrado y aceptando cualquier usuario y contraseña (`MP_SMTP_AUTH_ACCEPT_ANY`): así se prueba
  el mismo camino de login que usará producción. Solo local.
- La aplicación lee `SMTP_HOST`, `SMTP_PORT`, `SMTP_TLS`, `SMTP_USER`, `SMTP_PASSWORD` y
  `EMAIL_FROM` del entorno. En producción cambian host, puerto, TLS, credenciales y remitente
  (ver comentario en `.env.example`).
