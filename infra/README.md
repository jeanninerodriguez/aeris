# infra

Docker Compose local (PostgreSQL y almacenamiento S3) y scripts de apoyo. Los volúmenes
locales no se versionan. **Todo lo de este directorio es solo para desarrollo local.**

## Servicios

| Servicio | Imagen | URL local |
|---|---|---|
| PostgreSQL 17 | `postgres:17.6-alpine` | `127.0.0.1:5432` |
| Garage (API S3) | `dxflrs/garage:v2.5.0` | `http://127.0.0.1:3900` |
| Garage (API de administración) | igual | `http://127.0.0.1:3903` (`/health` sin token) |

Todos los puertos se publican solo en `127.0.0.1`. Garage no tiene consola web. Los volúmenes con
nombre son `aeris_postgres_data`, `aeris_garage_meta` y `aeris_garage_data`.

## Arranque

Desde la raíz del repositorio:

```bash
cp -n .env.example .env     # solo la primera vez; no sobrescribe si ya existe; .env está ignorado por git
docker compose --env-file .env -f infra/docker-compose.yml up -d
infra/scripts/init-storage.sh   # layout, bucket aeris-dev privado, clave de desarrollo y CORS
docker compose --env-file .env -f infra/docker-compose.yml ps   # ambos «healthy»
```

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
PGPASSWORD=dev-only-change-me psql -h 127.0.0.1 -p 5432 -U aeris_dev -d aeris
```

`aeris_dev` es el superusuario de arranque del contenedor (`POSTGRES_USER`). **Solo sirve para
aprovisionar los roles**: un superusuario se salta RLS, así que ni la API ni Alembic lo usan.

## Roles de la base de datos y migraciones (T05)

| Rol | Uso | Atributos |
|---|---|---|
| `aeris_dev` | solo `provision_roles.py` | superusuario del contenedor |
| `aeris_owner` | Alembic; propietario del esquema y de las tablas | sin superusuario ni BYPASSRLS |
| `aeris_app` | la API; no es propietario de nada | sin superusuario ni BYPASSRLS |
| `aeris_auth` | propietario de `login_lookup`; sin login | sin BYPASSRLS |

Las contraseñas (`AERIS_OWNER_PASSWORD`, `AERIS_APP_PASSWORD`) están en `.env` (ficticias en
`.env.example`). Tras arrancar PostgreSQL, desde `apps/api`:

```bash
uv run python scripts/provision_roles.py   # idempotente; hay que repetirlo tras un `down -v`
uv run alembic upgrade head                # como aeris_owner
uv run alembic downgrade base              # deshace la 0001 (solo en desarrollo)
```

Si falta el aprovisionamiento, la API no conecta y `test_health` se omite con un mensaje que lo indica.
Para dar de alta una empresa a mano como `aeris_owner` hay que fijar antes `app.tenant_id` con el UUID
de la empresa nueva (`SELECT set_config('app.tenant_id', '<uuid>', true)` en la misma transacción).

## Almacenamiento S3 (Garage)

- Endpoint `http://127.0.0.1:3900`, región `garage`, estilo de ruta (`path`), firma SigV4.
- Bucket `aeris-dev`, privado: solo se accede con URLs firmadas o con la clave de desarrollo.
- Credenciales y origen CORS (`http://localhost:3000`) en `.env` (`S3_*`). Son ficticios.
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
