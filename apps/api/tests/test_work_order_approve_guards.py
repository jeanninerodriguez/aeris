"""Approve (T9) repite las comprobaciones de submit: firma y checklist (hallazgo 1, 23/11)."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.orm import Session, sessionmaker

from tests.approve_helpers import make_approvable
from tests.test_auth_http import error_of
from tests.wo_helpers import (
    MANAGER,
    MANAGER_TECH,
    as_user,
    audit_rows,
    new_user,
    transition,
    work_order_row,
)


def approve_as_manager(api: TestClient, admin: Engine, wo: str):  # type: ignore[no-untyped-def]
    as_user(api, new_user(admin, MANAGER))
    return transition(api, wo, "approve")


def assert_nothing_changed(admin: Engine, wo: str) -> None:
    row = work_order_row(admin, wo)
    assert row["status"] == "pending_approval" and row["closed_at"] is None
    assert not [r for r in audit_rows(admin, wo) if r["action_type"].startswith("transition")]


@pytest.mark.parametrize("template", [False, True], ids=["sin_plantilla", "con_checklist_completo"])
def test_approve_without_signature_is_422(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session], template: bool
) -> None:
    wo, _ = make_approvable(api, tadmin, tfactory, template=template, signed=False)
    response = approve_as_manager(api, tadmin, wo)
    assert response.status_code == 422, response.text
    assert error_of(response)["code"] == "signature_missing"
    assert set(response.json()["error"]) == {"code", "message", "request_id"}
    assert_nothing_changed(tadmin, wo)


def test_approve_with_incomplete_checklist_is_422(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    wo, _ = make_approvable(api, tadmin, tfactory, complete=False)
    response = approve_as_manager(api, tadmin, wo)
    assert response.status_code == 422, response.text
    error = response.json()["error"]
    assert error["code"] == "checklist_incomplete"
    assert error["missing_items"] == []
    assert error["missing_measurements"] == ["supply_air_temp_c"]
    assert_nothing_changed(tadmin, wo)


def test_incomplete_checklist_is_reported_before_the_missing_signature(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    wo, _ = make_approvable(api, tadmin, tfactory, signed=False)
    with tadmin.begin() as conn:
        conn.execute(
            text("UPDATE wo_checklist SET return_air_temp_c = NULL WHERE work_order_id = :i"),
            {"i": wo},
        )
    response = approve_as_manager(api, tadmin, wo)
    assert (response.status_code, error_of(response)["code"]) == (422, "checklist_incomplete")
    assert_nothing_changed(tadmin, wo)


@pytest.mark.parametrize("template", [False, True], ids=["sin_plantilla", "con_plantilla"])
def test_approve_with_signature_and_complete_checklist_is_200(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session], template: bool
) -> None:
    wo, _ = make_approvable(api, tadmin, tfactory, template=template)
    response = approve_as_manager(api, tadmin, wo)
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "completed"
    assert work_order_row(tadmin, wo)["closed_at"] is not None
    kinds = [r["action_type"] for r in audit_rows(tadmin, wo)]
    assert kinds.count("transition.approve") == 1


def test_forbidden_comes_before_422(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    wo, tech = make_approvable(api, tadmin, tfactory, signed=False)
    with tadmin.begin() as conn:
        conn.execute(
            text("UPDATE app_user SET roles = :r WHERE id = :i"),
            {"r": MANAGER_TECH, "i": tech["id"]},
        )
    as_user(api, tech)
    response = transition(api, wo, "approve")
    assert (response.status_code, error_of(response)["code"]) == (403, "forbidden")


def test_invalid_transition_comes_before_422(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    wo, _ = make_approvable(api, tadmin, tfactory, signed=False)
    with tadmin.begin() as conn:
        conn.execute(text("UPDATE work_order SET status = 'in_progress' WHERE id = :i"), {"i": wo})
    response = approve_as_manager(api, tadmin, wo)
    assert (response.status_code, error_of(response)["code"]) == (409, "invalid_transition")
