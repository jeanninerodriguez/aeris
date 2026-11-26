"""`has_report` en el detalle de la OT: finalizada y con informe guardado (S8, fase C).

La web lo usa para ofrecer «Descargar informe» solo cuando hay algo que descargar. Las OT
finalizadas antes de S8 no tienen informe.
"""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.orm import Session, sessionmaker

from tests.approve_helpers import make_approvable
from tests.test_report_http import Approved, approved, storage  # noqa: F401  (fixtures)
from tests.wo_helpers import (
    MANAGER,
    PATH,
    STATUSES,
    as_user,
    insert_work_order,
    make_site,
    new_user,
    transition,
)


def detail(api: TestClient, wo: str) -> dict[str, object]:
    response = api.get(f"{PATH}/{wo}")
    assert response.status_code == 200, response.text
    return dict(response.json())


@pytest.mark.parametrize("actor", ["manager", "assigned_technician"])
def test_an_approved_work_order_has_a_report(
    api: TestClient,
    approved: Approved,  # noqa: F811
    actor: str,
) -> None:
    if actor == "assigned_technician":
        as_user(api, approved.technician)
    assert detail(api, approved.wo)["has_report"] is True


@pytest.mark.parametrize("status", STATUSES)
def test_a_work_order_without_report_row_has_no_report(
    api: TestClient, tadmin: Engine, status: str
) -> None:
    technician = new_user(tadmin, "{technician}")
    wo = insert_work_order(
        tadmin,
        make_site(tadmin),
        status=status,
        technician=None if status == "pending" else technician["id"],
    )
    as_user(api, new_user(tadmin, MANAGER))
    assert detail(api, wo)["has_report"] is False


def test_a_report_of_a_work_order_not_completed_does_not_count(
    api: TestClient,
    tadmin: Engine,
    approved: Approved,  # noqa: F811
) -> None:
    with tadmin.begin() as conn:  # por la API no se llega a este estado
        conn.execute(
            text("UPDATE work_order SET status = 'pending_approval' WHERE id = :i"),
            {"i": approved.wo},
        )
    assert detail(api, approved.wo)["has_report"] is False


def test_the_approve_response_already_says_there_is_a_report(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    wo, _ = make_approvable(api, tadmin, tfactory)
    as_user(api, new_user(tadmin, MANAGER))
    assert detail(api, wo)["has_report"] is False
    response = transition(api, wo, "approve")
    assert response.status_code == 200, response.text
    assert response.json()["has_report"] is True


def test_openapi_declares_has_report_as_a_required_boolean(api: TestClient) -> None:
    schemas = api.get("/openapi.json").json()["components"]["schemas"]
    detail_schema = schemas["WorkOrderDetail"]
    assert detail_schema["properties"]["has_report"]["type"] == "boolean"
    assert "has_report" in detail_schema["required"]
    assert "has_report" not in schemas["WorkOrderListItem"]["properties"]
