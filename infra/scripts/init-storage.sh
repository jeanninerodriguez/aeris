#!/usr/bin/env bash
# Inicializa el almacenamiento local (Garage) de forma idempotente: layout de un nodo, bucket
# privado, clave de acceso de desarrollo y CORS. Solo para desarrollo local.
# Uso (desde la raíz del repositorio): infra/scripts/init-storage.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_FILE="${ENV_FILE:-$ROOT/.env}"
[ -f "$ENV_FILE" ] || { echo "Falta $ENV_FILE. Copia .env.example a .env." >&2; exit 1; }
set -a; . "$ENV_FILE"; set +a

garage() {
  docker compose -f "$ROOT/infra/docker-compose.yml" --env-file "$ENV_FILE" \
    exec -T garage /garage "$@" 2>/dev/null
}

# 1. Layout de un nodo (solo si el clúster aún no tiene ninguno).
if garage layout show | grep -q "No nodes currently have a role"; then
  node_id="$(garage status | grep -Eo '^[0-9a-f]{16}' | head -n1)"
  garage layout assign -z dev -c 1G "$node_id" >/dev/null
  garage layout apply --version 1 >/dev/null
  echo "Layout aplicado al nodo $node_id."
else
  echo "Layout ya existente."
fi

# 2. Bucket privado (Garage no tiene acceso público salvo que se active el modo web).
if garage bucket info "$S3_BUCKET" >/dev/null; then
  echo "Bucket $S3_BUCKET ya existente."
else
  garage bucket create "$S3_BUCKET" >/dev/null
  echo "Bucket $S3_BUCKET creado."
fi

# 3. Clave de desarrollo con permisos sobre ese bucket.
if garage key info "$S3_ACCESS_KEY_ID" >/dev/null; then
  echo "Clave de desarrollo ya existente."
else
  garage key import --yes -n aeris-dev "$S3_ACCESS_KEY_ID" "$S3_SECRET_ACCESS_KEY" >/dev/null
  echo "Clave de desarrollo importada."
fi
garage bucket allow --read --write --owner "$S3_BUCKET" --key "$S3_ACCESS_KEY_ID" >/dev/null

# 4. CORS del bucket (PutBucketCors reemplaza la configuración, es idempotente).
cors_xml="<CORSConfiguration><CORSRule>
<AllowedOrigin>${S3_CORS_ORIGIN}</AllowedOrigin>
<AllowedMethod>PUT</AllowedMethod><AllowedMethod>GET</AllowedMethod><AllowedMethod>HEAD</AllowedMethod>
<AllowedHeader>content-type</AllowedHeader><AllowedHeader>x-amz-*</AllowedHeader>
<ExposeHeader>ETag</ExposeHeader>
<MaxAgeSeconds>3600</MaxAgeSeconds>
</CORSRule></CORSConfiguration>"
curl -sS -f -o /dev/null -X PUT --data "$cors_xml" \
  --aws-sigv4 "aws:amz:${S3_REGION}:s3" --user "${S3_ACCESS_KEY_ID}:${S3_SECRET_ACCESS_KEY}" \
  "http://127.0.0.1:${GARAGE_S3_PORT}/${S3_BUCKET}?cors"
echo "CORS configurado para ${S3_CORS_ORIGIN}."
