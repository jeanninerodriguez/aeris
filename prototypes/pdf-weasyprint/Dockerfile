# Prototipo 3 (desechable): PDF con WeasyPrint. Todo corre dentro de la imagen; nada en el host.
FROM python:3.14-slim-trixie

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_PROJECT_ENVIRONMENT=/opt/venv \
    UV_LINK_MODE=copy \
    XDG_CACHE_HOME=/tmp \
    PATH=/opt/venv/bin:$PATH

# Librerías de sistema de WeasyPrint (Debian 13): Pango, Pango/FreeType y subconjuntos de HarfBuzz.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0 \
    && rm -rf /var/lib/apt/lists/*

# uv con versión fija; uv sync --frozen instala exactamente lo de uv.lock.
RUN pip install --no-cache-dir --root-user-action=ignore uv==0.13.6

WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-install-project

COPY fonts ./fonts
COPY assets ./assets
COPY templates ./templates
COPY src ./src

# Usuario sin privilegios. APP_UID debería coincidir con el del host para escribir en out/ montado.
ARG APP_UID=1000
RUN useradd --uid ${APP_UID} --no-create-home --shell /usr/sbin/nologin aeris \
    && mkdir -p /app/out \
    && chown aeris /app/out
USER aeris

CMD ["python", "src/run_cases.py"]
