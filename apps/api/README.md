# apps/api

API en FastAPI: dominio, endpoints, PDF y trabajos. Incluirá `seeds/checklists/` con las plantillas
versionadas. Python 3.14 (ver `.python-version` en la raíz), dependencias con uv.

## Uso local

Desde la raíz, con PostgreSQL levantado (`infra/README.md`) y `.env` copiado de `.env.example`:

```bash
cd apps/api
uv sync
uv run python scripts/provision_roles.py    # crea aeris_owner / aeris_app / aeris_auth (idempotente)
uv run alembic upgrade head                 # migraciones, como aeris_owner
uv run uvicorn aeris.main:app --reload      # http://127.0.0.1:8000
curl -i http://127.0.0.1:8000/api/v1/health
curl http://127.0.0.1:8000/openapi.json

uv run pytest
uv run pytest tests/test_tenant_isolation.py tests/test_tenancy_http.py   # aislamiento entre empresas, como aeris_app
uv run ruff format --check . && uv run ruff check .
uv run mypy

uv run python scripts/export_openapi.py     # escribe packages/api-client/openapi.json
```

La API conecta como `aeris_app` y Alembic como `aeris_owner` (`AERIS_*` del `.env`); `POSTGRES_*`
(superusuario) solo lo usa `provision_roles.py`. Los tests de migraciones y aislamiento usan
testcontainers (necesitan Docker) y no tocan la base de desarrollo.

Cuando cambia un modelo o un endpoint hay que regenerar el cliente de `packages/api-client`: desde
la raíz, `pnpm api-client` (exporta el OpenAPI y regenera tipos, Zod y hooks en un paso).

**Una migración ya aplicada no se edita**: cualquier cambio va en una migración nueva.
`alembic downgrade base` solo en desarrollo.

La configuración sale de variables de entorno (las `POSTGRES_*` del `.env` de la raíz, y
opcionalmente `POSTGRES_HOST`, `POSTGRES_PORT`, `LOG_LEVEL`). El test que usa la BD real se omite
si PostgreSQL no está disponible.

`HEALTH_DB_TIMEOUT_S` (2 por defecto; entre 0 y 10) es el límite de la comprobación de base de
datos de `GET /health`, resolución del nombre incluida: `connect_timeout` de psycopg no cubre el DNS.
Pasado el límite responde 503 sin detalles. **Es un arreglo solo de `/health`.** Pendiente para E1:
que cualquier petición falle rápido sin base de datos (resolución del nombre incluida), revisando
también los hilos abandonados: la comprobación corre en un ejecutor propio de 4 hilos y un hilo
bloqueado en libpq no se puede cancelar, solo termina cuando libpq acaba.

También hay imagen Docker (`Dockerfile`, perfil `stack` del Compose); ver `infra/README.md`.
