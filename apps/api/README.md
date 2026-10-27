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
uv run ruff format --check . && uv run ruff check .
uv run mypy
```

La API conecta como `aeris_app` y Alembic como `aeris_owner` (`AERIS_*` del `.env`); `POSTGRES_*`
(superusuario) solo lo usa `provision_roles.py`. Los tests de migraciones y aislamiento usan
testcontainers (necesitan Docker) y no tocan la base de desarrollo.

La configuración sale de variables de entorno (las `POSTGRES_*` del `.env` de la raíz, y
opcionalmente `POSTGRES_HOST`, `POSTGRES_PORT`, `LOG_LEVEL`). El test que usa la BD real se omite
si PostgreSQL no está disponible.
