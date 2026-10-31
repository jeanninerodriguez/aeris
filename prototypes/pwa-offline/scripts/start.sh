#!/usr/bin/env bash
# Arranca el prototipo en producción (puerto 3100) con las variables de ~/aeris/.env solo en el
# entorno del proceso del servidor.
# S3_PUBLIC_ENDPOINT (https://<túnel-garage>, sin barra final) es el host con el que se FIRMAN las
# URLs: va en ~/aeris/.env o delante del comando, y el valor de la línea de comandos manda.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
ROOT="$(cd ../.. && pwd)"
CLI_ENDPOINT="${S3_PUBLIC_ENDPOINT-}"
set -a; . "${ENV_FILE:-$ROOT/.env}"; set +a
[ -n "$CLI_ENDPOINT" ] && S3_PUBLIC_ENDPOINT="$CLI_ENDPOINT"
if [ -z "${S3_PUBLIC_ENDPOINT-}" ]; then
  echo "AVISO: sin S3_PUBLIC_ENDPOINT se firma con localhost:3900; el móvil recibirá 403/fallo de red." >&2
else
  S3_PUBLIC_ENDPOINT="${S3_PUBLIC_ENDPOINT%/}"
  export S3_PUBLIC_ENDPOINT
  echo "Las URLs de subida se firman para: $S3_PUBLIC_ENDPOINT" >&2
fi
exec pnpm start -p 3100
