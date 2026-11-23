"""Submit (T6) exige el checklist completo cuando la OT lo lleva (S5, paso 3)."""

import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.orm import Session, sessionmaker

from tests.checklist_helpers import (
    ITEMS,
    MEASUREMENTS,
    TECH,
    answer,
    checklist_url,
    put,
    set_typology,
)
from tests.conftest import TENANT_A, TENANT_B
from tests.test_auth_http import csrf
from tests.wo_helpers import (
    MANAGER,
    PATH,
    Site,
    as_user,
    audit_rows,
    insert_work_order,
    make_site,
    new_user,
    sign_work_order,
    transition,
    work_order_row,
)

VALUES = {"supply_air_temp_c": 12, "return_air_temp_c": 24, "air_speed_ms": 2.5}


def typed_site(admin: Engine, *typologies: str, tenant: str = TENANT_A) -> Site:
    """Empresa ficticia con un equipo por cada tipología indicada (misma instalación)."""
    site = make_site(admin, tenant, equipment_count=len(typologies))
    for equipment_id, typology in zip(site.equipment, typologies, strict=True):
        set_typology(admin, [equipment_id], typology)
    return site


def in_progress(
    admin: Engine, *typologies: str, tenant: str = TENANT_A, **extra: Any
) -> tuple[str, dict[str, str]]:
    technician = new_user(admin, TECH, tenant)
    site = typed_site(admin, *(typologies or ("wall_split",)), tenant=tenant)
    wo = insert_work_order(
        admin, site, status=extra.pop("status", "in_progress"), technician=technician["id"],
        **extra,
    )  # fmt: skip
    return wo, technician


def fill(
    api: TestClient, wo: str, skip_items: tuple[str, ...] = (), skip_meas: tuple[str, ...] = ()
):  # type: ignore[no-untyped-def]
    body: dict[str, Any] = {"answers": [answer(c) for c in ITEMS if c not in skip_items]}
    body.update({k: v for k, v in VALUES.items() if k not in skip_meas})
    response = put(api, wo, body)
    assert response.status_code == 200, response.text


def status_and_code(response: Any) -> tuple[int, str | None]:
    body = response.json()
    return response.status_code, body.get("error", {}).get("code")


def test_complete_checklist_submits(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    wo, tech = in_progress(tadmin)
    as_user(api, tech)
    fill(api, wo)
    sign_work_order(tfactory, wo)
    response = transition(api, wo, "submit")
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "pending_approval"


def test_missing_required_item_is_422(api: TestClient, tadmin: Engine) -> None:
    wo, tech = in_progress(tadmin)
    as_user(api, tech)
    fill(api, wo, skip_items=("noise_vibration",))
    response = transition(api, wo, "submit")
    assert status_and_code(response) == (422, "checklist_incomplete")
    error = response.json()["error"]
    assert error["missing_items"] == ["noise_vibration"]
    assert error["missing_measurements"] == []
    assert set(error) == {"code", "message", "request_id", "missing_items", "missing_measurements"}


def test_missing_measurement_is_422(api: TestClient, tadmin: Engine) -> None:
    wo, tech = in_progress(tadmin)
    as_user(api, tech)
    fill(api, wo, skip_meas=("return_air_temp_c",))
    response = transition(api, wo, "submit")
    assert status_and_code(response) == (422, "checklist_incomplete")
    error = response.json()["error"]
    assert error["missing_items"] == []
    assert error["missing_measurements"] == ["return_air_temp_c"]


def test_measurement_cleared_with_null_counts_as_missing(api: TestClient, tadmin: Engine) -> None:
    wo, tech = in_progress(tadmin)
    as_user(api, tech)
    fill(api, wo)
    assert put(api, wo, {"air_speed_ms": None}).status_code == 200
    response = transition(api, wo, "submit")
    assert response.json()["error"]["missing_measurements"] == ["air_speed_ms"]


def test_several_missing_come_out_in_order(api: TestClient, tadmin: Engine) -> None:
    wo, tech = in_progress(tadmin)
    as_user(api, tech)
    skipped_items = ("remote_control", "filters", "condensate_pump")
    skipped_meas = ("air_speed_ms", "supply_air_temp_c")
    fill(api, wo, skip_items=skipped_items, skip_meas=skipped_meas)
    error = transition(api, wo, "submit").json()["error"]
    assert error["missing_items"] == ["filters", "condensate_pump", "remote_control"]
    assert error["missing_measurements"] == ["supply_air_temp_c", "air_speed_ms"]


def test_nothing_saved_reports_everything(api: TestClient, tadmin: Engine) -> None:
    # Sin fila wo_checklist: se evalúa contra la plantilla vigente.
    wo, tech = in_progress(tadmin)
    as_user(api, tech)
    response = transition(api, wo, "submit")
    assert status_and_code(response) == (422, "checklist_incomplete")
    error = response.json()["error"]
    assert error["missing_items"] == ITEMS
    assert error["missing_measurements"] == list(MEASUREMENTS)


def test_na_answer_counts_as_answered(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    wo, tech = in_progress(tadmin)
    as_user(api, tech)
    body: dict[str, Any] = {"answers": [answer(c) for c in ITEMS if c != "condensate_pump"]}
    body["answers"].append(answer("condensate_pump", "na"))
    body.update(VALUES)
    assert put(api, wo, body).status_code == 200
    sign_work_order(tfactory, wo)
    assert transition(api, wo, "submit").status_code == 200


def test_without_template_submit_works_as_before(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    technician = new_user(tadmin, TECH)
    cases = {
        "ducted": insert_work_order(
            tadmin, typed_site(tadmin, "ducted"), status="in_progress", technician=technician["id"]
        ),
        "corrective": insert_work_order(
            tadmin, typed_site(tadmin, "wall_split"), status="in_progress",
            technician=technician["id"], type="corrective",
        ),
    }  # fmt: skip
    no_checklist = insert_work_order(
        tadmin, typed_site(tadmin, "wall_split"), status="in_progress", technician=technician["id"]
    )
    with tadmin.begin() as conn:
        conn.execute(
            text("UPDATE work_order SET has_checklist = false WHERE id = :i"), {"i": no_checklist}
        )
    cases["has_checklist_false"] = no_checklist
    as_user(api, technician)
    for name, wo in cases.items():
        assert api.get(checklist_url(wo)).status_code == 404, name
        sign_work_order(tfactory, wo)
        response = transition(api, wo, "submit")
        assert response.status_code == 200, (name, response.text)
        assert response.json()["status"] == "pending_approval"


def test_cassette_has_checklist_and_submit_requires_it(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    wo, tech = in_progress(tadmin, "cassette")
    as_user(api, tech)
    assert api.get(checklist_url(wo)).status_code == 200
    assert status_and_code(transition(api, wo, "submit")) == (422, "checklist_incomplete")
    fill(api, wo)
    sign_work_order(tfactory, wo)
    assert transition(api, wo, "submit").status_code == 200


def test_wall_split_plus_cassette_has_checklist(api: TestClient, tadmin: Engine) -> None:
    wo, tech = in_progress(tadmin, "wall_split", "cassette")
    as_user(api, tech)
    assert api.get(checklist_url(wo)).status_code == 200
    assert status_and_code(transition(api, wo, "submit")) == (422, "checklist_incomplete")


def test_wall_split_plus_ducted_has_no_checklist(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    wo, tech = in_progress(tadmin, "wall_split", "ducted")
    as_user(api, tech)
    assert api.get(checklist_url(wo)).status_code == 404
    sign_work_order(tfactory, wo)
    assert transition(api, wo, "submit").status_code == 200


def test_not_assigned_technician_gets_403_before_422(api: TestClient, tadmin: Engine) -> None:
    wo, _ = in_progress(tadmin)
    # Un técnico puro ajeno no ve la OT (404); el gerente-técnico la ve pero no es suya.
    other = new_user(tadmin, "{manager,technician}")
    as_user(api, other)
    response = transition(api, wo, "submit")
    assert status_and_code(response) == (403, "forbidden")
    assert "missing_items" not in response.json()["error"]


def test_wrong_status_gets_409_before_422(api: TestClient, tadmin: Engine) -> None:
    for status in ("assigned", "pending_approval"):
        wo, tech = in_progress(tadmin, status=status)
        as_user(api, tech)
        response = transition(api, wo, "submit")
        assert status_and_code(response) == (409, "invalid_transition"), status
        assert "missing_items" not in response.json()["error"]


def test_422_changes_nothing(api: TestClient, tadmin: Engine) -> None:
    wo, tech = in_progress(tadmin)
    as_user(api, tech)
    fill(api, wo, skip_items=("filters",))
    before = len(audit_rows(tadmin, wo))
    assert status_and_code(transition(api, wo, "submit")) == (422, "checklist_incomplete")
    row = work_order_row(tadmin, wo)
    assert row["status"] == "in_progress"
    assert row["submitted_at"] is None
    actions = [r["action_type"] for r in audit_rows(tadmin, wo)]
    assert "transition.submit" not in actions
    assert len(actions) == before


def test_other_tenant_technician_gets_404(api: TestClient, tadmin: Engine) -> None:
    wo, _ = in_progress(tadmin)
    foreign = new_user(tadmin, TECH, TENANT_B)
    as_user(api, foreign)
    response = transition(api, wo, "submit")
    assert status_and_code(response) == (404, "work_order_not_found")
    assert "missing_items" not in response.json()["error"]
    assert work_order_row(tadmin, wo)["status"] == "in_progress"


def test_existing_errors_keep_their_shape(api: TestClient, tadmin: Engine) -> None:
    wo, tech = in_progress(tadmin)
    as_user(api, tech)
    cases = [
        (api.get(f"{PATH}/{uuid.uuid4()}"), 404, "work_order_not_found", {}),
        (transition(api, wo, "approve"), 403, "forbidden", {}),
        (transition(api, wo, "start"), 409, "invalid_transition", {}),
    ]
    for response, status, code, _ in cases:
        assert response.status_code == status
        assert set(response.json()) == {"error"}
        assert set(response.json()["error"]) == {"code", "message", "request_id"}
        assert response.json()["error"]["code"] == code
    as_user(api, new_user(tadmin, MANAGER))
    invalid = api.post(
        f"{PATH}/{wo}/transitions/request-fix", json={"reason": ""}, headers=csrf(api)
    )
    assert invalid.status_code == 422
    assert set(invalid.json()["error"]) == {"code", "message", "request_id", "fields"}
    assert invalid.json()["error"]["code"] == "validation_error"


def test_submit_evaluates_after_the_row_lock(
    api: TestClient, tadmin: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    """La comprobación del checklist ocurre tras `load_work_order(lock=True)` (FOR UPDATE).

    Un test con dos conexiones y tiempos sería frágil; se fija el orden con espías.
    """
    from aeris.checklists import service as checklist_service
    from aeris.work_orders import completeness
    from aeris.work_orders import service as wo_service

    calls: list[str] = []
    real_load = wo_service.load_work_order
    real_missing = checklist_service.missing_for_submit

    def load_spy(*args: Any, **kwargs: Any) -> Any:
        calls.append(f"load(lock={kwargs.get('lock', False)})")
        return real_load(*args, **kwargs)

    def missing_spy(*args: Any, **kwargs: Any) -> Any:
        calls.append("missing")
        return real_missing(*args, **kwargs)

    monkeypatch.setattr(wo_service, "load_work_order", load_spy)
    # La comprobación checklist -> fotos vive en work_orders.completeness desde S6.
    monkeypatch.setattr(completeness, "missing_for_submit", missing_spy)
    wo, tech = in_progress(tadmin)
    as_user(api, tech)
    assert transition(api, wo, "submit").status_code == 422
    assert calls == ["load(lock=True)", "missing"]
