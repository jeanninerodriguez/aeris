"""scripts/submit_work_order_dev.py: lógica pura (cuerpo del checklist y lectura de errores)."""

import httpx

import submit_work_order_dev as script  # scripts/ está en sys.path por conftest
from aeris.checklists.schemas import ChecklistSave


def test_fill_body_marks_every_item_ok_with_fixed_measurements() -> None:
    checklist = {"items": [{"code": "filters"}, {"code": "remote_control"}]}
    body = script.checklist_fill_body(checklist)
    assert body["answers"] == [
        {"item_code": "filters", "result": "ok"},
        {"item_code": "remote_control", "result": "ok"},
    ]
    assert body["supply_air_temp_c"] == 12
    assert body["return_air_temp_c"] == 24
    assert body["air_speed_ms"] == 2.5


def test_fill_body_is_accepted_by_the_api_schema() -> None:
    body = script.checklist_fill_body({"items": [{"code": "filters"}]})
    assert ChecklistSave.model_validate(body).air_speed_ms == 2.5


def test_error_code_reads_the_standard_error_shape() -> None:
    ok = httpx.Response(404, json={"error": {"code": "checklist_not_found", "message": "x"}})
    assert script.error_code(ok) == "checklist_not_found"
    assert script.error_code(httpx.Response(404, json={"detail": "x"})) is None
    assert script.error_code(httpx.Response(500, content=b"no json")) is None
    assert script.error_code(httpx.Response(404, json={"error": {"code": 5}})) is None
