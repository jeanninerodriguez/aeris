#!/usr/bin/env bash
# Comprueba que la versión de Python en uso y la del Dockerfile de la API coinciden con
# .python-version (fuente única). Falla si alguna difiere. Lo usa el CI y se puede lanzar en local.
# Uso (desde la raíz del repositorio, con las dependencias de la API ya instaladas):
#   infra/scripts/check-python-version.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
expected="$(tr -d '[:space:]' < "$ROOT/.python-version")"
fail=0

actual="$(cd "$ROOT/apps/api" && uv run --frozen python -c 'import platform; print(platform.python_version())')"
if [ "$actual" != "$expected" ]; then
  echo "python en uso: $actual; .python-version: $expected" >&2
  fail=1
fi

# Todas las etapas «FROM python:<versión>-…» del Dockerfile deben llevar la versión fijada.
froms="$(sed -nE 's/^FROM python:([0-9]+\.[0-9]+\.[0-9]+).*/\1/p' "$ROOT/apps/api/Dockerfile")"
[ -n "$froms" ] || { echo "No hay líneas FROM python:X.Y.Z en apps/api/Dockerfile" >&2; fail=1; }
for v in $froms; do
  if [ "$v" != "$expected" ]; then
    echo "Dockerfile: FROM python:$v; .python-version: $expected" >&2
    fail=1
  fi
done

[ "$fail" -eq 0 ] && echo "Python $expected: coincide el entorno y el Dockerfile."
exit "$fail"
