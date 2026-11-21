"""GET/PUT /api/v1/work-orders/{id}/checklist: contrato, permisos, idempotencia y aislamiento."""

import json
import shutil
import uuid
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from aeris.checklists import templates
from tests.checklist_helpers import (
    ITEMS,
    MEASUREMENTS,
    TECH,
    answer,
    answer_rows,
    checklist_row,
    checklist_url,
    make_checklist_wo,
    put,
    put_raw,
    save_audits,
    split_site,
)
from tests.conftest import TENANT_A, TENANT_B
from tests.test_auth_http import error_of
from tests.wo_helpers import (
    ADMIN,
    MANAGER,
    MANAGER_TECH,
    as_user,
    insert_work_order,
    new_user,
)

OUT_KEYS = {
    "template_code", "template_version", "items", "supply_air_temp_c", "return_air_temp_c",
    "air_speed_ms",
}  # fmt: skip
ITEM_KEYS = {"code", "label", "response_type", "required", "result", "observation"}


@pytest.fixture(autouse=True)
def _fresh_template_cache() -> Any:
    templates.clear_cache()
    yield
    templates.clear_cache()


def _items(data: dict[str, Any]) -> dict[str, Any]:
    return {i["code"]: i for i in data["items"]}


def _code(response: Any) -> str:
    return str(error_of(response)["code"])


# ---- Flujo normal


def test_get_returns_the_empty_skeleton_without_writing(api: TestClient, tadmin: Engine) -> None:
    wo, tech = make_checklist_wo(tadmin)
    as_user(api, tech)
    response = api.get(checklist_url(wo))
    assert response.status_code == 200, response.text
    data = response.json()
    assert set(data) == OUT_KEYS
    assert (data["template_code"], data["template_version"]) == ("split_preventivo", 1)
    assert [i["code"] for i in data["items"]] == ITEMS
    for item in data["items"]:
        assert set(item) == ITEM_KEYS
        assert item["result"] is None and item["observation"] is None
        assert item["label"]["es"] and item["label"]["en"]
        assert item["required"] is True
    assert _items(data)["condensate_pump"]["response_type"] == "ok_incidencia_na"
    assert _items(data)["filters"]["response_type"] == "ok_incidencia"
    assert all(data[m] is None for m in MEASUREMENTS)
    assert checklist_row(tadmin, wo) is None
    assert answer_rows(tadmin, wo) == {}
    assert save_audits(tadmin, wo) == []


def test_partial_put_then_get_then_second_put_accumulates(api: TestClient, tadmin: Engine) -> None:
    wo, tech = make_checklist_wo(tadmin)
    as_user(api, tech)
    first = put(
        api,
        wo,
        {
            "answers": [answer("filters"), answer("condensate_pump", "na")],
            "supply_air_temp_c": 8.5,
        },
    )
    assert first.status_code == 200, first.text
    assert set(first.json()) == OUT_KEYS
    assert api.get(checklist_url(wo)).json() == first.json()
    items = _items(first.json())
    assert items["filters"]["result"] == "ok"
    assert items["condensate_pump"]["result"] == "na"
    assert items["noise_vibration"]["result"] is None
    assert first.json()["supply_air_temp_c"] == 8.5
    assert first.json()["return_air_temp_c"] is None
    # Orden de la plantilla, no del cuerpo ni de inserción.
    assert [i["code"] for i in first.json()["items"]] == ITEMS

    second = put(
        api,
        wo,
        {
            "answers": [answer("noise_vibration", "incident", "  Vibra al arrancar ")],
            "return_air_temp_c": 24,
            "air_speed_ms": 2.25,
        },
    )
    assert second.status_code == 200
    data = second.json()
    items = _items(data)
    assert (items["filters"]["result"], items["condensate_pump"]["result"]) == ("ok", "na")
    assert items["noise_vibration"]["result"] == "incident"
    assert items["noise_vibration"]["observation"] == "Vibra al arrancar"
    assert (data["supply_air_temp_c"], data["return_air_temp_c"], data["air_speed_ms"]) == (
        8.5,
        24.0,
        2.25,
    )
    assert api.get(checklist_url(wo)).json() == data
    assert set(answer_rows(tadmin, wo)) == {"filters", "condensate_pump", "noise_vibration"}


def test_changing_an_answer_updates_it(api: TestClient, tadmin: Engine) -> None:
    wo, tech = make_checklist_wo(tadmin)
    as_user(api, tech)
    put(api, wo, {"answers": [answer("filters", "incident", "Sucios")]})
    response = put(api, wo, {"answers": [answer("filters", "ok")]})
    item = _items(response.json())["filters"]
    assert (item["result"], item["observation"]) == ("ok", None)
    assert len(answer_rows(tadmin, wo)) == 1


def test_measurement_semantics_present_null_absent(api: TestClient, tadmin: Engine) -> None:
    wo, tech = make_checklist_wo(tadmin)
    as_user(api, tech)
    put(api, wo, {"supply_air_temp_c": 10, "return_air_temp_c": -3.5, "air_speed_ms": 1.5})
    # Ausente: intacta. Presente: se asigna. Null: se borra.
    data = put(api, wo, {"return_air_temp_c": 20.25, "air_speed_ms": None}).json()
    assert data["supply_air_temp_c"] == 10.0
    assert data["return_air_temp_c"] == 20.25
    assert data["air_speed_ms"] is None
    data = put(api, wo, {"answers": [answer("filters")]}).json()
    assert data["supply_air_temp_c"] == 10.0 and data["return_air_temp_c"] == 20.25


def test_decimal_values_are_stored_exactly(api: TestClient, tadmin: Engine) -> None:
    wo, tech = make_checklist_wo(tadmin)
    as_user(api, tech)
    assert put_raw(api, wo, '{"supply_air_temp_c": 12.34, "air_speed_ms": 0.07}').status_code == 200
    row = checklist_row(tadmin, wo)
    assert str(row["supply_air_temp_c"]) == "12.34"
    assert str(row["air_speed_ms"]) == "0.07"


@pytest.mark.parametrize(
    "raw",
    [
        '{"supply_air_temp_c": 12.345}',
        '{"return_air_temp_c": -0.001}',
        '{"air_speed_ms": 1.005}',
        '{"air_speed_ms": 1e-30}',
    ],
)
def test_more_than_two_decimals_is_422_and_not_rounded(
    api: TestClient, tadmin: Engine, raw: str
) -> None:
    wo, tech = make_checklist_wo(tadmin)
    as_user(api, tech)
    response = put_raw(api, wo, raw)
    assert (response.status_code, _code(response)) == (422, "validation_error")
    assert checklist_row(tadmin, wo) is None  # no se guardó nada, ni redondeado


def test_manager_technician_assigned_can_write(api: TestClient, tadmin: Engine) -> None:
    user = new_user(tadmin, MANAGER_TECH)
    wo = insert_work_order(tadmin, split_site(tadmin), status="in_progress", technician=user["id"])
    as_user(api, user)
    assert put(api, wo, {"answers": [answer("filters")]}).status_code == 200
    assert api.get(checklist_url(wo)).status_code == 200


# ---- Idempotencia, plantilla fija y auditoría


def test_same_put_twice_is_idempotent(api: TestClient, tadmin: Engine) -> None:
    wo, tech = make_checklist_wo(tadmin)
    as_user(api, tech)
    body = {
        "answers": [answer("filters"), answer("pipe_insulation", "incident", "Rota")],
        "air_speed_ms": 1.2,
    }
    first = put(api, wo, body)
    row_1 = dict(checklist_row(tadmin, wo))
    answers_1 = {k: dict(v) for k, v in answer_rows(tadmin, wo).items()}
    second = put(api, wo, body)
    assert first.status_code == second.status_code == 200
    assert first.json() == second.json()
    assert dict(checklist_row(tadmin, wo)) == row_1  # updated_at estable
    assert {k: dict(v) for k, v in answer_rows(tadmin, wo).items()} == answers_1
    assert len(save_audits(tadmin, wo)) == 1


def test_noop_put_writes_nothing(api: TestClient, tadmin: Engine) -> None:
    wo, tech = make_checklist_wo(tadmin)
    as_user(api, tech)
    for body in ({}, {"answers": []}, {"air_speed_ms": None}):
        response = put(api, wo, body)
        assert response.status_code == 200
        assert all(i["result"] is None for i in response.json()["items"])
    assert checklist_row(tadmin, wo) is None
    assert save_audits(tadmin, wo) == []


def test_template_version_is_fixed_in_the_row(
    api: TestClient, tadmin: Engine, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    wo, tech = make_checklist_wo(tadmin)
    as_user(api, tech)
    put(api, wo, {"answers": [answer("filters")]})
    row = checklist_row(tadmin, wo)
    assert (row["template_code"], row["template_version"]) == ("split_preventivo", 1)

    # Sale una versión 2 con solo dos ítems y pasa a ser la vigente.
    v1 = json.loads(Path("seeds/checklists/split_preventivo.v1.json").read_text("utf-8"))
    v2 = {**v1, "version": 2, "items": v1["items"][:2]}
    shutil.copy("seeds/checklists/split_preventivo.v1.json", tmp_path)
    (tmp_path / "split_preventivo.v2.json").write_text(json.dumps(v2), encoding="utf-8")
    monkeypatch.setattr(templates, "seeds_dir", lambda: tmp_path)
    monkeypatch.setitem(templates._CURRENT, "preventive", ("split_preventivo", 2))
    templates.clear_cache()

    # La OT ya empezada conserva la v1 (lectura y escritura).
    data = api.get(checklist_url(wo)).json()
    assert data["template_version"] == 1 and len(data["items"]) == 9
    assert put(api, wo, {"answers": [answer("noise_vibration")]}).status_code == 200
    assert checklist_row(tadmin, wo)["template_version"] == 1
    # Una OT nueva (sin fila) usa la vigente y la fija en su primer PUT.
    wo2, tech2 = make_checklist_wo(tadmin)
    as_user(api, tech2)
    assert api.get(checklist_url(wo2)).json()["template_version"] == 2
    assert put(api, wo2, {"answers": [answer("noise_vibration")]}).status_code == 422
    assert put(api, wo2, {"answers": [answer("filters")]}).json()["template_version"] == 2
    assert checklist_row(tadmin, wo2)["template_version"] == 2


def test_audit_row_lists_changes_without_free_text(api: TestClient, tadmin: Engine) -> None:
    wo, tech = make_checklist_wo(tadmin)
    as_user(api, tech)
    secret = "TEXTO-LIBRE-SECRETO"
    put(api, wo, {"answers": [answer("filters", "incident", secret)], "supply_air_temp_c": 9})
    put(api, wo, {"answers": [answer("filters", "ok", secret + "2")], "supply_air_temp_c": 9.5})
    audits = save_audits(tadmin, wo)
    assert len(audits) == 2
    for row in audits:
        assert (row["entity"], row["action_type"]) == ("work_order", "checklist.save")
        assert str(row["user_id"]) == tech["id"]
        assert "TEXTO-LIBRE" not in json.dumps(row["delta_payload"])
    first, second = (a["delta_payload"] for a in audits)
    assert first["answers"] == [
        {"item_code": "filters", "from": None, "to": "incident", "observation_changed": True}
    ]
    assert second["answers"] == [
        {"item_code": "filters", "from": "incident", "to": "ok", "observation_changed": True}
    ]
    assert first["measurements"] == [{"field": "supply_air_temp_c", "from": None, "to": "9.00"}]
    assert second["measurements"] == [{"field": "supply_air_temp_c", "from": "9.00", "to": "9.50"}]
    assert first["template_code"] == "split_preventivo" and first["template_version"] == 1


def test_only_changed_items_are_audited(api: TestClient, tadmin: Engine) -> None:
    wo, tech = make_checklist_wo(tadmin)
    as_user(api, tech)
    put(api, wo, {"answers": [answer("filters"), answer("pipe_insulation")]})
    put(api, wo, {"answers": [answer("filters"), answer("pipe_insulation", "incident", "x")]})
    delta = save_audits(tadmin, wo)[1]["delta_payload"]
    assert [a["item_code"] for a in delta["answers"]] == ["pipe_insulation"]
    assert delta["measurements"] == []


def test_observation_is_stripped_and_empty_is_null(api: TestClient, tadmin: Engine) -> None:
    wo, tech = make_checklist_wo(tadmin)
    as_user(api, tech)
    body = {"answers": [answer("filters", "ok", "   "), answer("condensate_pump", "na", " ok \n")]}
    assert put(api, wo, body).status_code == 200
    rows = answer_rows(tadmin, wo)
    assert rows["filters"]["observation"] is None
    assert rows["condensate_pump"]["observation"] == "ok"


# ---- Errores de la OT y permisos


def test_requires_a_session(api: TestClient, tadmin: Engine) -> None:
    wo, _ = make_checklist_wo(tadmin)
    assert api.get(checklist_url(wo)).status_code == 401
    assert api.put(checklist_url(wo), json={}).status_code == 401


def test_unknown_work_order_is_404(api: TestClient, tadmin: Engine) -> None:
    as_user(api, new_user(tadmin, TECH))
    missing = str(uuid.uuid4())
    for response in (api.get(checklist_url(missing)), put(api, missing, {})):
        assert (response.status_code, _code(response)) == (404, "work_order_not_found")


@pytest.mark.parametrize("roles", [MANAGER, ADMIN])
def test_manager_and_admin_read_any_but_cannot_write(
    api: TestClient, tadmin: Engine, roles: str
) -> None:
    wo, tech = make_checklist_wo(tadmin)
    as_user(api, tech)
    put(api, wo, {"answers": [answer("filters")]})
    as_user(api, new_user(tadmin, roles))
    data = api.get(checklist_url(wo)).json()
    assert _items(data)["filters"]["result"] == "ok"
    response = put(api, wo, {"answers": [answer("filters", "incident", "x")]})
    assert (response.status_code, _code(response)) == (403, "forbidden")
    assert answer_rows(tadmin, wo)["filters"]["result"] == "ok"


def test_manager_technician_not_assigned_cannot_write(api: TestClient, tadmin: Engine) -> None:
    wo, _ = make_checklist_wo(tadmin)
    as_user(api, new_user(tadmin, MANAGER_TECH))
    assert api.get(checklist_url(wo)).status_code == 200  # gerente: lee toda la empresa
    response = put(api, wo, {"answers": [answer("filters")]})
    assert (response.status_code, _code(response)) == (403, "forbidden")
    assert answer_rows(tadmin, wo) == {}


def test_other_technician_neither_reads_nor_writes(api: TestClient, tadmin: Engine) -> None:
    wo, tech_a = make_checklist_wo(tadmin)
    as_user(api, tech_a)
    put(api, wo, {"answers": [answer("filters")]})
    as_user(api, new_user(tadmin, TECH))
    for response in (api.get(checklist_url(wo)), put(api, wo, {"answers": [answer("filters")]})):
        assert (response.status_code, _code(response)) == (404, "work_order_not_found")
    assert answer_rows(tadmin, wo)["filters"]["result"] == "ok"


@pytest.mark.parametrize("status", ["assigned", "pending_approval", "completed", "cancelled"])
def test_put_is_409_unless_in_progress(api: TestClient, tadmin: Engine, status: str) -> None:
    wo, tech = make_checklist_wo(tadmin, status=status)
    as_user(api, tech)
    response = put(api, wo, {"answers": [answer("filters")]})
    assert (response.status_code, _code(response)) == (409, "work_order_not_editable")
    assert checklist_row(tadmin, wo) is None and save_audits(tadmin, wo) == []
    assert api.get(checklist_url(wo)).status_code == 200  # leer, en cualquier estado


def test_pending_work_order_without_technician_is_not_visible_to_technicians(
    api: TestClient, tadmin: Engine
) -> None:
    wo = insert_work_order(tadmin, split_site(tadmin), status="pending")
    as_user(api, new_user(tadmin, TECH))
    assert api.get(checklist_url(wo)).status_code == 404
    as_user(api, new_user(tadmin, MANAGER))
    assert api.get(checklist_url(wo)).status_code == 200  # esqueleto, aunque sin técnico


def test_put_by_the_wrong_user_in_a_wrong_state_prefers_403(
    api: TestClient, tadmin: Engine
) -> None:
    # Orden efectivo: 404 OT, 404 plantilla, 403 permiso, 409 estado, 422 contenido.
    wo, _ = make_checklist_wo(tadmin, status="completed")
    as_user(api, new_user(tadmin, MANAGER))
    assert _code(put(api, wo, {"answers": [answer("inventado")]})) == "forbidden"


def test_state_is_checked_before_item_codes(api: TestClient, tadmin: Engine) -> None:
    wo, tech = make_checklist_wo(tadmin, status="assigned")
    as_user(api, tech)
    assert _code(put(api, wo, {"answers": [answer("inventado")]})) == "work_order_not_editable"


# ---- Validación


def test_unknown_item_code_and_na_not_allowed(api: TestClient, tadmin: Engine) -> None:
    wo, tech = make_checklist_wo(tadmin)
    as_user(api, tech)
    response = put(api, wo, {"answers": [answer("filters"), answer("inventado")]})
    assert (response.status_code, _code(response)) == (422, "invalid_item_code")
    assert "inventado" not in response.text
    response = put(api, wo, {"answers": [answer("filters"), answer("filters_x", "na")]})
    assert _code(response) == "invalid_item_code"
    response = put(api, wo, {"answers": [answer("filters", "na")]})
    assert (response.status_code, _code(response)) == (422, "na_not_allowed")
    assert put(api, wo, {"answers": [answer("condensate_pump", "na")]}).status_code == 200
    # Un 422 no deja nada a medias.
    wo2, tech2 = make_checklist_wo(tadmin)
    as_user(api, tech2)
    put(api, wo2, {"answers": [answer("filters"), answer("inventado")], "air_speed_ms": 1})
    assert checklist_row(tadmin, wo2) is None and answer_rows(tadmin, wo2) == {}


def _invalid_bodies() -> list[Any]:
    ok = answer("filters")
    return [
        {"answers": [answer("filters", "incident")]},
        {"answers": [answer("filters", "incident", "   ")]},
        {"answers": [answer("filters", "ok", "x" * 2001)]},
        {"answers": [ok, ok]},
        {"answers": [answer("")]},
        {"answers": [answer("x" * 101)]},
        {"answers": [{"item_code": "filters", "result": "maybe"}]},
        {"answers": [{"item_code": "filters"}]},
        {"answers": [{**ok, "extra": 1}]},
        {"answers": [answer(f"i{n}") for n in range(51)]},
        {"answers": "filters"},
        {"supply_air_temp_c": 100.01},
        {"supply_air_temp_c": -100.01},
        {"return_air_temp_c": 1000},
        {"air_speed_ms": -0.01},
        {"air_speed_ms": 100.01},
        {"air_speed_ms": 1.234},
        {"air_speed_ms": "abc"},
        {"tenant_id": TENANT_B},
        {"template_version": 9},
    ]


@pytest.mark.parametrize("body", _invalid_bodies(), ids=lambda b: next(iter(b)))
def test_invalid_bodies_are_422(api: TestClient, tadmin: Engine, body: dict[str, Any]) -> None:
    wo, tech = make_checklist_wo(tadmin)
    as_user(api, tech)
    response = put(api, wo, body)
    assert (response.status_code, _code(response)) == (422, "validation_error")
    assert checklist_row(tadmin, wo) is None and save_audits(tadmin, wo) == []
    assert "x" * 50 not in response.text  # no repite lo recibido


@pytest.mark.parametrize("token", ["NaN", "Infinity", "-Infinity"])
@pytest.mark.parametrize("field", MEASUREMENTS)
def test_non_finite_numbers_are_422(
    api: TestClient, tadmin: Engine, field: str, token: str
) -> None:
    wo, tech = make_checklist_wo(tadmin)
    as_user(api, tech)
    response = put_raw(api, wo, f'{{"{field}": {token}}}')
    assert (response.status_code, _code(response)) == (422, "validation_error")
    assert checklist_row(tadmin, wo) is None


def test_boundary_values_are_accepted(api: TestClient, tadmin: Engine) -> None:
    wo, tech = make_checklist_wo(tadmin)
    as_user(api, tech)
    body = {
        "answers": [answer("filters", "incident", "x" * 2000)],
        "supply_air_temp_c": -100,
        "return_air_temp_c": 100,
        "air_speed_ms": 0,
    }
    assert put(api, wo, body).status_code == 200


def test_put_needs_csrf(api: TestClient, tadmin: Engine) -> None:
    wo, tech = make_checklist_wo(tadmin)
    as_user(api, tech)
    response = api.put(checklist_url(wo), json={})
    assert (response.status_code, _code(response)) == (403, "csrf_failed")


# ---- Aislamiento entre empresas


@pytest.mark.parametrize("roles", [TECH, MANAGER, ADMIN, MANAGER_TECH])
def test_other_company_gets_404_on_read_and_write(
    api: TestClient, tadmin: Engine, roles: str
) -> None:
    wo, tech = make_checklist_wo(tadmin)
    as_user(api, tech)
    put(api, wo, {"answers": [answer("filters")], "air_speed_ms": 1})
    before = (dict(checklist_row(tadmin, wo)), len(save_audits(tadmin, wo)))
    as_user(api, new_user(tadmin, roles, TENANT_B))
    for response in (api.get(checklist_url(wo)), put(api, wo, {"answers": [answer("filters")]})):
        assert (response.status_code, _code(response)) == (404, "work_order_not_found")
        assert wo not in response.text
    assert (dict(checklist_row(tadmin, wo)), len(save_audits(tadmin, wo))) == before


def test_company_b_technician_assigned_in_b_works_and_a_is_untouched(
    api: TestClient, tadmin: Engine
) -> None:
    wo_a, _ = make_checklist_wo(tadmin)
    wo_b, tech_b = make_checklist_wo(tadmin, tenant=TENANT_B)
    as_user(api, tech_b)
    assert put(api, wo_b, {"answers": [answer("filters")]}).status_code == 200
    assert answer_rows(tadmin, wo_a) == {}
    with tadmin.connect() as conn:
        tenant = conn.execute(
            text("SELECT tenant_id FROM wo_checklist_answer WHERE work_order_id = :w"),
            {"w": wo_b},
        ).scalar_one()
    assert str(tenant) == TENANT_B != TENANT_A


# ---- Contrato OpenAPI


def test_openapi_documents_the_checklist(api: TestClient) -> None:
    spec = api.get("/openapi.json").json()
    op = spec["paths"]["/api/v1/work-orders/{work_order_id}/checklist"]
    assert set(op) == {"get", "put"}
    assert {"200", "401", "403", "404"} <= set(op["get"]["responses"])
    assert {"200", "401", "403", "404", "409", "422"} <= set(op["put"]["responses"])
    for method in ("get", "put"):
        assert "checklists" in op[method]["tags"]
        ok = op[method]["responses"]["200"]["content"]["application/json"]["schema"]
        assert ok["$ref"].endswith("ChecklistOut")
    schemas = spec["components"]["schemas"]
    assert set(schemas["ChecklistOut"]["properties"]) == OUT_KEYS
    assert schemas["ChecklistSave"]["properties"]["answers"]["maxItems"] == 50
    answer_props = schemas["AnswerIn"]["properties"]
    assert (answer_props["item_code"]["minLength"], answer_props["item_code"]["maxLength"]) == (
        1,
        100,
    )
    assert answer_props["result"]["enum"] == ["ok", "incident", "na"]
    observation = next(b for b in answer_props["observation"]["anyOf"] if b.get("type") == "string")
    assert observation["maxLength"] == 2000

    def number_branch(prop: dict[str, Any]) -> dict[str, Any]:
        return next(b for b in prop["anyOf"] if b.get("type") == "number")

    # Contrato: las mediciones son `number` (o null) en la entrada y en la salida, nunca string.
    measurements = ("supply_air_temp_c", "return_air_temp_c", "air_speed_ms")
    for name in measurements:
        types = {b.get("type") for b in schemas["ChecklistSave"]["properties"][name]["anyOf"]}
        assert types == {"number", "null"}, (name, types)
        out_types = {b.get("type") for b in schemas["ChecklistOut"]["properties"][name]["anyOf"]}
        assert out_types == {"number", "null"}, (name, out_types)

    props = schemas["ChecklistSave"]["properties"]
    for name in ("supply_air_temp_c", "return_air_temp_c"):
        branch = number_branch(props[name])
        assert (branch["minimum"], branch["maximum"]) == (-100, 100)
    branch = number_branch(props["air_speed_ms"])
    assert (branch["minimum"], branch["maximum"]) == (0, 100)
