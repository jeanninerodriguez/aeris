# Imagen de la API de Aeris. Contexto de build: la raíz del repositorio (ver infra/docker-compose.yml).
# Solo para staging local por ahora; sin secretos: toda la configuración llega por variables de entorno.

# ---- Etapa 1: dependencias y paquete en un entorno virtual (aquí vive uv) ----
FROM python:3.14.4-slim-trixie AS builder

COPY --from=ghcr.io/astral-sh/uv:0.13.5 /uv /usr/local/bin/uv

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never

WORKDIR /app

# Capa de dependencias: solo cambia si cambia el lockfile.
COPY apps/api/pyproject.toml apps/api/uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --no-install-project

# Paquete aeris (instalado, no editable, para poder copiar solo el .venv).
COPY apps/api/README.md ./README.md
COPY apps/api/src ./src
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --no-editable

# ---- Etapa 2: imagen final, sin uv ni herramientas de compilación ----
FROM python:3.14.4-slim-trixie

ENV PATH="/app/.venv/bin:$PATH" \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    XDG_CACHE_HOME=/tmp

# Librerías de sistema de WeasyPrint (Debian 13): Pango, Pango/FreeType y subconjuntos de HarfBuzz
# (las mismas del prototipo del PDF, ADR 0003). Solo en la etapa final; sin herramientas de compilación.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0 \
    && rm -rf /var/lib/apt/lists/*

RUN groupadd --system --gid 10001 aeris \
    && useradd --system --uid 10001 --gid aeris --no-create-home --shell /usr/sbin/nologin aeris

WORKDIR /app

COPY --from=builder --chown=aeris:aeris /app/.venv ./.venv
# Alembic se lanza desde esta misma imagen con el comando aparte (servicio «migrate»).
COPY --chown=aeris:aeris apps/api/alembic.ini ./alembic.ini
COPY --chown=aeris:aeris apps/api/migrations ./migrations
# Plantillas de checklist (datos versionados); se leen de ./seeds/checklists (CHECKLIST_SEEDS_DIR).
COPY --chown=aeris:aeris apps/api/seeds ./seeds
# Fuentes de marca (Montserrat e Inter, con sus licencias OFL) para el informe PDF.
COPY --chown=aeris:aeris apps/api/assets ./assets

USER aeris

EXPOSE 8000

HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=5 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health', timeout=4)"]

# 0.0.0.0 es dentro del contenedor; Compose publica el puerto solo en 127.0.0.1 del anfitrión.
CMD ["uvicorn", "aeris.main:app", "--host", "0.0.0.0", "--port", "8000"]
