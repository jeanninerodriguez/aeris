"""Submit (T6) exige la firma de la OT (S7 paso 2a, parte B).

Rojo previo: antes de este cambio submit enviaba sin firma. Motivo de cada grupo:
- sin firma: el envío se rechaza con `signature_missing` y no cambia nada;
- checklist y firma a la vez: el error del checklist sale primero (orden acordado);
- con firma: el envío pasa y la firma se conserva.
"""

from fastapi.testclient import TestClient
from sqlalchemy import Engine
from sqlalchemy.orm import Session, sessionmaker

from tests.test_signature_http import (
    code_of,
    fill,
    no_template_wo,
    ready,
    sig_url,
    sign,
    signature_row,
)
from tests.wo_helpers import as_user, audit_rows, transition, work_order_row


def assert_unsigned_submit_is_rejected(api: TestClient, tadmin: Engine, wo: str) -> None:
    response = transition(api, wo, "submit")
    assert (response.status_code, code_of(response)) == (422, "signature_missing")
    assert set(response.json()["error"]) == {"code", "message", "request_id"}
    row = work_order_row(tadmin, wo)
    assert row["status"] == "in_progress" and row["submitted_at"] is None
    assert not [r for r in audit_rows(tadmin, wo) if r["action_type"].startswith("transition")]


def test_submit_without_signature_and_without_template_is_422(
    api: TestClient, tadmin: Engine
) -> None:
    wo, tech = no_template_wo(tadmin)
    as_user(api, tech)
    assert_unsigned_submit_is_rejected(api, tadmin, wo)


def test_submit_without_signature_and_complete_checklist_is_422(
    api: TestClient, tadmin: Engine
) -> None:
    wo, _ = ready(tadmin, api)
    assert_unsigned_submit_is_rejected(api, tadmin, wo)


def test_incomplete_checklist_is_reported_before_the_missing_signature(
    api: TestClient, tadmin: Engine
) -> None:
    wo, _ = ready(tadmin, api, complete=False)
    response = transition(api, wo, "submit")
    assert (response.status_code, code_of(response)) == (422, "checklist_incomplete")
    assert "missing_items" in response.json()["error"]


def test_submit_with_signature_passes_and_the_signature_stays(
    api: TestClient, tadmin: Engine
) -> None:
    wo, _ = ready(tadmin, api)
    signed = sign(api, wo).json()
    response = transition(api, wo, "submit")
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "pending_approval"
    assert api.get(sig_url(wo)).json() == signed
    assert signature_row(tadmin, wo) is not None


def test_signing_after_filling_late_then_submit(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    # Sin firma 422; firmada, 200 (flujo completo por HTTP).
    wo, _ = ready(tadmin, api, complete=False)
    fill(api, wo)
    assert transition(api, wo, "submit").status_code == 422
    assert sign(api, wo).status_code == 201
    assert transition(api, wo, "submit").status_code == 200
