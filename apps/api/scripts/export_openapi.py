"""Exporta el OpenAPI de la API a packages/api-client/openapi.json.

Importa la app y llama a app.openapi(): no arranca el servidor ni se conecta a la base de datos.
La salida es determinista (claves ordenadas, UTF-8, LF), así que regenerar sin cambios en los
modelos no deja diferencias en Git.

    cd apps/api && uv run python scripts/export_openapi.py
"""

import json
from pathlib import Path

from aeris.main import app

# apps/api/scripts/export_openapi.py -> raíz del repositorio
_ROOT = Path(__file__).resolve().parents[3]
OUTPUT = _ROOT / "packages" / "api-client" / "openapi.json"


def main() -> None:
    schema = app.openapi()
    OUTPUT.write_text(
        json.dumps(schema, indent=2, sort_keys=True, ensure_ascii=False) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    print(f"OpenAPI escrito en {OUTPUT.relative_to(_ROOT)}")


if __name__ == "__main__":
    main()
