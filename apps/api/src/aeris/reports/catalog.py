"""Catálogo de textos del informe PDF (CLAUDE.md §7.9: ningún texto visible fuera de catálogos).

Un archivo JSON plano por idioma en `reports/i18n/<idioma>.json`. Hoy solo existe `es`; el inglés
queda fuera del MVP de este paso.
"""

import json
from functools import cache
from pathlib import Path

_DIR = Path(__file__).parent / "i18n"
SUPPORTED = ("es",)


@cache
def load(language: str) -> dict[str, str]:
    if language not in SUPPORTED:
        raise ValueError(f"idioma no soportado en el informe: {language}")
    raw = json.loads((_DIR / f"{language}.json").read_text(encoding="utf-8"))
    if not isinstance(raw, dict) or not all(
        isinstance(k, str) and isinstance(v, str) for k, v in raw.items()
    ):
        raise ValueError("catálogo del informe inválido: debe ser un objeto plano de textos")
    return raw
