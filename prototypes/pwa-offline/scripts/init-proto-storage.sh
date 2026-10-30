#!/usr/bin/env bash
# Prototipo 2: bucket propio «aeris-proto» en el Garage local (no toca el CORS de aeris-dev) y CORS
# para los orígenes que se pasen como argumentos. Idempotente. Solo desarrollo local.
# Uso: scripts/init-proto-storage.sh http://localhost:3100 [https://xxx.trycloudflare.com ...]
set -euo pipefail
[ "$#" -ge 1 ] || { echo "Uso: $0 <origen> [<origen> ...]" >&2; exit 1; }

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
ENV_FILE="${ENV_FILE:-$ROOT/.env}"
set -a; . "$ENV_FILE"; set +a
BUCKET="${S3_PROTO_BUCKET:-aeris-proto}"

garage() {
  docker compose -f "$ROOT/infra/docker-compose.yml" --env-file "$ENV_FILE" \
    exec -T garage /garage "$@" 2>/dev/null
}

garage bucket info "$BUCKET" >/dev/null || { garage bucket create "$BUCKET" >/dev/null; echo "Bucket $BUCKET creado."; }
garage bucket allow --read --write --owner "$BUCKET" --key "$S3_ACCESS_KEY_ID" >/dev/null

origins=""
for o in "$@"; do origins+="<AllowedOrigin>${o%/}</AllowedOrigin>"; done
cors_xml="<CORSConfiguration><CORSRule>${origins}
<AllowedMethod>PUT</AllowedMethod><AllowedMethod>GET</AllowedMethod><AllowedMethod>HEAD</AllowedMethod>
<AllowedHeader>content-type</AllowedHeader><AllowedHeader>x-amz-*</AllowedHeader>
<ExposeHeader>ETag</ExposeHeader><MaxAgeSeconds>3600</MaxAgeSeconds>
</CORSRule></CORSConfiguration>"
curl -sS -f -o /dev/null -X PUT --data "$cors_xml" \
  --aws-sigv4 "aws:amz:${S3_REGION}:s3" --user "${S3_ACCESS_KEY_ID}:${S3_SECRET_ACCESS_KEY}" \
  "http://127.0.0.1:${GARAGE_S3_PORT}/${BUCKET}?cors"
echo "CORS de $BUCKET: $*"
