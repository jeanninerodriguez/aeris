# Imagen de la web de Aeris (Next.js, salida standalone). Contexto de build: la raíz del repositorio
# (ver infra/docker-compose.yml). Solo para staging local por ahora; sin secretos: API_URL y el resto
# de la configuración llegan por variables de entorno al arrancar, no al compilar.

# ---- Etapa 1: dependencias del workspace de pnpm (solo manifiestos y lockfile) ----
FROM node:24.22.1-trixie-slim AS deps

# pnpm lo fija «packageManager» del package.json raíz; corepack lo descarga y verifica su firma.
RUN corepack enable

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json ./apps/web/package.json
COPY packages/tokens/package.json ./packages/tokens/package.json
COPY packages/api-client/package.json ./packages/api-client/package.json
RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

# ---- Etapa 2: build de producción ----
FROM deps AS builder

ENV NEXT_TELEMETRY_DISABLED=1

# Rutas concretas, nunca «COPY . .»: sin .env, .env.local ni node_modules del anfitrión.
COPY packages/tokens ./packages/tokens
COPY packages/api-client ./packages/api-client
COPY apps/web ./apps/web
RUN pnpm --filter @aeris/web build

# ---- Etapa 3: imagen final, solo el servidor autónomo ----
FROM node:24.22.1-trixie-slim

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000

RUN groupadd --system --gid 10001 aeris \
    && useradd --system --uid 10001 --gid aeris --no-create-home --shell /usr/sbin/nologin aeris

WORKDIR /app

COPY --from=builder --chown=aeris:aeris /app/apps/web/.next/standalone ./
COPY --from=builder --chown=aeris:aeris /app/apps/web/.next/static ./apps/web/.next/static

USER aeris

EXPOSE 3000

# «/» no consulta la API: la web sigue «healthy» aunque la API caiga (el estado lo muestra /status).
HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=5 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:3000/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

# 0.0.0.0 es dentro del contenedor; Compose publica el puerto solo en 127.0.0.1 del anfitrión.
CMD ["node", "apps/web/server.js"]
