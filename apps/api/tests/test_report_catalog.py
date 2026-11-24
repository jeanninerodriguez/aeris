"""Catálogo de textos y plantilla del informe: sin texto fuera del catálogo y sin frases vedadas.

CLAUDE.md §7.9 y §9: ningún texto visible fuera de los catálogos; prohibido «firma digital»,
afirmar cumplimiento legal o RITE, «automático» y llamar «certificado» al informe.
"""

import json
import re
from pathlib import Path

import pytest

from aeris.reports import catalog
from tests.report_helpers import FORBIDDEN

PACKAGE = Path(catalog.__file__).parent
TEMPLATES = sorted((PACKAGE / "templates").glob("*"))


def test_catalog_is_valid_flat_spanish_json() -> None:
    texts = catalog.load("es")
    assert texts and all(isinstance(k, str) and isinstance(v, str) for k, v in texts.items())
    assert texts["doc_title"] == "Informe de intervención"
    assert texts["signature_section"] == "Conformidad con la intervención"


def test_unknown_language_is_rejected() -> None:
    with pytest.raises(ValueError, match="idioma"):
        catalog.load("fr")


def test_catalog_has_no_forbidden_phrases() -> None:
    offenders = {k: v for k, v in catalog.load("es").items() if FORBIDDEN.search(v)}
    assert offenders == {}


@pytest.mark.parametrize("path", TEMPLATES, ids=lambda p: p.name)
def test_templates_have_no_forbidden_phrases(path: Path) -> None:
    assert FORBIDDEN.search(path.read_text(encoding="utf-8")) is None


def test_template_only_uses_catalog_keys_that_exist() -> None:
    used = set()
    for path in TEMPLATES:
        source = path.read_text(encoding="utf-8")
        used |= set(re.findall(r"\bt\.([a-z0-9_]+)", source))
        used |= set(re.findall(r"\bt\[['\"]([a-z0-9_]+)['\"]\]", source))
    assert used, "la plantilla no usa el catálogo"
    assert used <= set(catalog.load("es")), used - set(catalog.load("es"))


def test_html_template_has_no_hardcoded_visible_words() -> None:
    """Todo el texto visible sale del catálogo: entre etiquetas solo hay expresiones Jinja."""
    html = (PACKAGE / "templates" / "report.html.j2").read_text(encoding="utf-8")
    html = re.sub(r"\{#.*?#\}", "", html, flags=re.DOTALL)
    html = re.sub(r"\{%.*?%\}", "", html, flags=re.DOTALL)
    html = re.sub(r"\{\{.*?\}\}", "", html, flags=re.DOTALL)
    html = re.sub(r"<style.*?</style>", "", html, flags=re.DOTALL)
    visible = re.findall(r">([^<>]*)<", html)
    words = [w for chunk in visible for w in re.findall(r"[A-Za-zÁÉÍÓÚáéíóúñÑ]{3,}", chunk)]
    assert words == []


def test_catalog_file_is_utf8_json_object() -> None:
    raw = (PACKAGE / "i18n" / "es.json").read_text(encoding="utf-8")
    assert isinstance(json.loads(raw), dict)
