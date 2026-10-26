# infra

Docker Compose local (PostgreSQL y almacenamiento S3) y scripts de despliegue. Los volúmenes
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
cp .env.example .env        # solo la primera vez; .env está ignorado por git
docker compose -f infra/docker-compose.yml --env-file .env up -d
infra/scripts/init-storage.sh   # layout, bucket aeris-dev privado, clave de desarrollo y CORS
docker compose -f infra/docker-compose.yml --env-file .env ps   # ambos «healthy»
```

`init-storage.sh` es idempotente: se puede ejecutar cuantas veces haga falta. Hay que lanzarlo una
vez tras crear los volúmenes (primer arranque o tras `down -v`).

## Parada

```bash
docker compose -f infra/docker-compose.yml --env-file .env down       # conserva los datos
docker compose -f infra/docker-compose.yml --env-file .env down -v    # borra también los volúmenes
```

## Conectar con PostgreSQL

```bash
docker compose -f infra/docker-compose.yml --env-file .env exec postgres psql -U aeris_dev -d aeris
# o, con psql instalado en tu máquina:
PGPASSWORD=dev-only-change-me psql -h 127.0.0.1 -p 5432 -U aeris_dev -d aeris
```

El usuario `aeris_dev` es el propietario de la base de desarrollo. Los roles de la aplicación y de
migraciones se crean en T05.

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
la imagen oficial `dxflrs/garage` y tag fijo. Es **solo para desarrollo local**: el almacenamiento
de producción se elige en T15 (hosting). Detalle en
[`docs/adr/0005-almacenamiento-local.md`](../docs/adr/0005-almacenamiento-local.md).
