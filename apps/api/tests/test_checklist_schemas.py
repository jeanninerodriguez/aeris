"""Esquemas de entrada del checklist, sin base de datos."""

import json
from typing import Any

import pytest
from pydantic import ValidationError

from aeris.checklists.schemas import AnswerIn, ChecklistSave


def test_defaults_and_fields_set() -> None:
    body = ChecklistSave.model_validate({})
    assert body.answers == []
    assert body.model_fields_set == set()
    body = ChecklistSave.model_validate({"air_speed_ms": None})
    assert body.air_speed_ms is None
    assert "air_speed_ms" in body.model_fields_set


def test_observation_is_stripped_and_empty_becomes_none() -> None:
    assert AnswerIn(item_code="filters", result="ok", observation="  hola \n").observation == "hola"
    assert AnswerIn(item_code="filters", result="ok", observation="   ").observation is None
    assert AnswerIn(item_code="filters", result="ok").observation is None


@pytest.mark.parametrize("observation", [None, "", "  \t\n "])
def test_incident_needs_an_observation(observation: str | None) -> None:
    with pytest.raises(ValidationError):
        AnswerIn(item_code="filters", result="incident", observation=observation)


def test_observation_limits_and_nul() -> None:
    assert AnswerIn(item_code="a", result="ok", observation="x" * 2000)
    with pytest.raises(ValidationError):
        AnswerIn(item_code="a", result="ok", observation="x" * 2001)
    with pytest.raises(ValidationError):
        AnswerIn(item_code="a", result="ok", observation="a\x00b")


@pytest.mark.parametrize("code", ["", "x" * 101])
def test_item_code_length(code: str) -> None:
    with pytest.raises(ValidationError):
        AnswerIn(item_code=code, result="ok")


def test_unknown_result_and_extra_fields_are_rejected() -> None:
    for bad in ({"result": "maybe"}, {"extra": 1}, {"result": "OK"}):
        with pytest.raises(ValidationError):
            AnswerIn.model_validate({"item_code": "filters", "result": "ok"} | bad)
    with pytest.raises(ValidationError):
        ChecklistSave.model_validate({"tenant_id": "x"})


def test_duplicate_item_codes_and_too_many_answers() -> None:
    ok = {"item_code": "filters", "result": "ok"}
    with pytest.raises(ValidationError):
        ChecklistSave.model_validate({"answers": [ok, ok]})
    many = [{"item_code": f"i{n}", "result": "ok"} for n in range(51)]
    with pytest.raises(ValidationError):
        ChecklistSave.model_validate({"answers": many})
    assert ChecklistSave.model_validate({"answers": many[:50]})


@pytest.mark.parametrize(
    ("field", "value", "valid"),
    [
        ("supply_air_temp_c", -100, True),
        ("supply_air_temp_c", 100, True),
        ("supply_air_temp_c", -100.01, False),
        ("return_air_temp_c", 100.01, False),
        ("return_air_temp_c", 12.34, True),
        ("return_air_temp_c", 12.345, False),
        ("return_air_temp_c", 12.3, True),
        ("supply_air_temp_c", -0.001, False),
        ("air_speed_ms", 1e-30, False),
        ("air_speed_ms", 0, True),
        ("air_speed_ms", 100, True),
        ("air_speed_ms", -0.01, False),
        ("air_speed_ms", 100.01, False),
    ],
)
def test_measurement_ranges_and_decimals(field: str, value: float, valid: bool) -> None:
    raw = json.dumps({field: value})
    if valid:
        body = ChecklistSave.model_validate_json(raw)
        assert getattr(body, field) == float(value)  # contrato: number
    else:
        with pytest.raises(ValidationError):
            ChecklistSave.model_validate_json(raw)


@pytest.mark.parametrize("token", ["NaN", "Infinity", "-Infinity"])
def test_non_finite_measurements_are_rejected(token: str) -> None:
    for field in ("supply_air_temp_c", "air_speed_ms"):
        with pytest.raises(ValidationError):
            ChecklistSave.model_validate_json(f'{{"{field}": {token}}}')
        with pytest.raises(ValidationError):
            ChecklistSave.model_validate({field: float(token.lower().replace("infinity", "inf"))})


def test_validation_error_does_not_echo_the_observation() -> None:
    data: dict[str, Any] = {
        "answers": [{"item_code": "a", "result": "ok", "observation": "S" * 2001}]
    }
    with pytest.raises(ValidationError) as info:
        ChecklistSave.model_validate(data)
    assert "SSSS" not in info.value.errors(include_input=False).__repr__()
