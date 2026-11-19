"""Cargador de plantillas de checklist (seeds/checklists/*.json). Sin base de datos."""

import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from aeris.checklists import templates
from aeris.checklists.templates import (
    ChecklistTemplate,
    TemplateNotFoundError,
    current_template,
    load_template,
)

EXPECTED_CODES = [
    "filters",
    "condensate_tray_drain",
    "condensate_pump",
    "indoor_coil_cleaning",
    "outdoor_coil_fan",
    "pipe_insulation",
    "electrical_connections",
    "noise_vibration",
    "remote_control",
]


def _item(code: str, order: int, **changes: object) -> dict[str, object]:
    item: dict[str, object] = {
        "code": code,
        "label": {"es": "Texto", "en": "Text"},
        "response_type": "ok_incidencia",
        "required": True,
        "order": order,
    }
    return item | changes


def _write(directory: Path, name: str, data: object) -> None:
    (directory / name).write_text(
        data if isinstance(data, str) else json.dumps(data), encoding="utf-8"
    )


@pytest.fixture(autouse=True)
def _fresh_cache() -> None:
    templates.clear_cache()


def test_split_preventivo_v1_has_nine_items_in_order() -> None:
    template = load_template("split_preventivo", 1)
    assert (template.code, template.version) == ("split_preventivo", 1)
    assert [i.code for i in template.items] == EXPECTED_CODES
    assert [i.order for i in template.items] == [10, 20, 30, 40, 50, 60, 70, 80, 90]


def test_split_preventivo_types_required_and_labels() -> None:
    template = load_template("split_preventivo", 1)
    for item in template.items:
        assert item.required is True
        assert item.label.es.strip() and item.label.en.strip()
        expected = "ok_incidencia_na" if item.code == "condensate_pump" else "ok_incidencia"
        assert item.response_type == expected, item.code


def test_current_template_for_preventive_is_split_preventivo_v1() -> None:
    template = current_template("preventive")
    assert (template.code, template.version) == ("split_preventivo", 1)


@pytest.mark.parametrize("wo_type", ["corrective", "installation", "other"])
def test_no_current_template_for_other_types(wo_type: str) -> None:
    with pytest.raises(TemplateNotFoundError):
        current_template(wo_type)


def test_unknown_version_and_code_are_rejected() -> None:
    with pytest.raises(TemplateNotFoundError):
        load_template("split_preventivo", 2)
    with pytest.raises(TemplateNotFoundError):
        load_template("no_existe", 1)


@pytest.mark.parametrize("code", ["../etc/passwd", "a/b", "A_B", ""])
def test_code_cannot_escape_the_seeds_directory(code: str) -> None:
    with pytest.raises(TemplateNotFoundError):
        load_template(code, 1)


def test_reads_are_cached() -> None:
    assert load_template("split_preventivo", 1) is load_template("split_preventivo", 1)


def test_invalid_json_is_rejected(tmp_path: Path) -> None:
    _write(tmp_path, "x.v1.json", "{no es json")
    with pytest.raises(ValueError, match=r"x\.v1\.json"):
        load_template("x", 1, directory=tmp_path)


def test_header_must_match_file_name(tmp_path: Path) -> None:
    _write(tmp_path, "x.v1.json", {"code": "y", "version": 1, "items": [_item("a", 10)]})
    with pytest.raises(ValueError, match="no coincide"):
        load_template("x", 1, directory=tmp_path)


def _template(items: list[dict[str, object]], **changes: object) -> dict[str, object]:
    return {"code": "x", "version": 1, "items": items} | changes


@pytest.mark.parametrize(
    "data",
    [
        _template([]),
        _template([_item("a", 10), _item("a", 20)]),  # código repetido
        _template([_item("a", 10), _item("b", 10)]),  # orden repetido
        _template([_item("a", 20), _item("b", 10)]),  # orden descendente
        _template([_item("a", 0)]),
        _template([_item("a", 10, response_type="numero")]),  # fuera de este alcance
        _template([_item("a", 10, response_type="otro")]),
        _template([_item("A b", 10)]),  # código no snake_case
        _template([_item("a", 10, label={"es": "Solo es"})]),
        _template([_item("a", 10, label={"es": " ", "en": "x"})]),
        _template([_item("a", 10, required="si")]),
        _template([_item("a", 10, incident_severity_default="alta")]),  # clave desconocida
        _template([_item("a", 10)], version=0),
        _template([_item("a", 10)], extra=1),
    ],
)
def test_model_rejects_invalid_templates(data: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        ChecklistTemplate.model_validate(data)


def test_model_is_immutable() -> None:
    template = load_template("split_preventivo", 1)
    with pytest.raises(ValidationError):
        template.version = 2  # type: ignore[misc]


def test_seeds_directory_comes_from_environment(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _write(tmp_path, "x.v3.json", _template([_item("a", 10)], version=3))
    monkeypatch.setenv("CHECKLIST_SEEDS_DIR", str(tmp_path))
    from aeris.config import get_settings

    get_settings.cache_clear()
    try:
        assert load_template("x", 3).version == 3
    finally:
        get_settings.cache_clear()
