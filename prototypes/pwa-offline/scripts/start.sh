#!/usr/bin/env bash
# Arranca el prototipo en producción (puerto 3100) con las variables de ~/aeris/.env solo en el
# entorno del proceso del servidor. Opcional: S3_PUBLIC_ENDPOINT=https://<túnel-garage> scripts/start.sh
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
ROOT="$(cd ../.. && pwd)"
set -a; . "${ENV_FILE:-$ROOT/.env}"; set +a
exec pnpm start -p 3100
