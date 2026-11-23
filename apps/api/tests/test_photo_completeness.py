"""Mínimo de 3 fotos en la firma, en submit y en approve, y fotos en la instantánea (S6, paso 2).

Orden común de comprobaciones: checklist -> fotos -> firma (en la firma no hay el último paso).
"""

import json
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, insert, text
from sqlalchemy.orm import Session, sessionmaker

from aeris.models import WoPhoto
from aeris.signatures.verify import verify_stored_signature
from tests.approve_helpers import make_approvable
from tests.conftest import TENANT_A
from tests.photo_helpers import sha256
from tests.test_auth_http import error_of
from tests.test_signature_http import no_template_wo, ready, sign, signature_row
from tests.wo_helpers import (
    MANAGER,
    add_photos,
    as_user,
    audit_rows,
    new_user,
    sign_work_order,
    transition,
    work_order_row,
)


def photos_missing(response: Any, count: int) -> None:
    assert response.status_code == 422, response.text
    error = response.json()["error"]
    assert error["code"] == "photos_missing"
    assert (error["photos_count"], error["photos_required"]) == (count, 3)
    assert set(error) == {"code", "message", "request_id", "photos_count", "photos_required"}


def delete_photos(admin: Engine, wo: str, keep: int) -> None:
    with admin.begin() as conn:
        conn.execute(
            text(
                "DELETE FROM wo_photo WHERE work_order_id = :w AND id NOT IN "
                "(SELECT id FROM wo_photo WHERE work_order_id = :w "
                "ORDER BY created_at, id LIMIT :k)"
            ),
            {"w": wo, "k": keep},
        )


# ---- Firma -------------------------------------------------------------------------------


@pytest.mark.parametrize("count", [0, 1, 2])
def test_signing_with_fewer_than_three_photos_is_422(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session], count: int
) -> None:
    wo, tech = no_template_wo(tadmin, photos=0)
    as_user(api, tech)
    add_photos(tfactory, wo, count)
    photos_missing(sign(api, wo), count)
    assert signature_row(tadmin, wo) is None
    assert [a for a in audit_rows(tadmin, wo) if a["action_type"] == "signature.create"] == []


def test_signing_with_three_photos_works(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    wo, tech = no_template_wo(tadmin, photos=0)
    as_user(api, tech)
    add_photos(tfactory, wo, 3)
    assert sign(api, wo).status_code == 201


def test_checklist_is_checked_before_the_photos_when_signing(
    api: TestClient, tadmin: Engine
) -> None:
    wo, _ = ready(tadmin, api, complete=False, photos=0)  # checklist incompleto y sin fotos
    response = sign(api, wo)
    assert response.status_code == 422
    assert error_of(response)["code"] == "checklist_incomplete"


def test_the_signature_snapshot_lists_the_photo_hashes_sorted_by_id(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    wo, tech = no_template_wo(tadmin, photos=0)
    as_user(api, tech)
    expected = []
    with tfactory() as session:
        session.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TENANT_A})
        for n in range(4):
            photo_id = uuid.uuid4()
            captured = datetime(2026, 11, 24, 9, n, 30, 250000, tzinfo=UTC) - timedelta(days=n)
            digest = sha256(photo_id.bytes)
            session.execute(
                insert(WoPhoto).values(
                    id=photo_id,
                    tenant_id=uuid.UUID(TENANT_A),
                    work_order_id=uuid.UUID(wo),
                    storage_key=f"{TENANT_A}/work-orders/{wo}/photos/{photo_id}.jpg",
                    sha256=digest,
                    size_bytes=1000,
                    width=10,
                    height=10,
                    content_type="image/jpeg",
                    captured_at=captured,
                    captured_at_source="device",
                    uploaded_by=uuid.UUID(tech["id"]),
                )
            )
            expected.append(
                {
                    "captured_at": captured.strftime("%Y-%m-%dT%H:%M:%S.%fZ"),
                    "id": str(photo_id),
                    "sha256": digest,
                }
            )
        session.commit()
    assert sign(api, wo).status_code == 201
    row = signature_row(tadmin, wo)
    assert row is not None
    snapshot = json.loads(row["snapshot"])
    assert snapshot["snapshot_version"] == 1
    assert snapshot["photos"] == sorted(expected, key=lambda p: p["id"])
    verify_stored_signature(
        row["snapshot"], row["snapshot_sha256"], bytes(row["signature_png"]), row["png_sha256"]
    )


# ---- Submit ------------------------------------------------------------------------------


def test_submit_without_enough_photos_is_422_before_the_missing_signature(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    wo, tech = no_template_wo(tadmin, photos=0)
    as_user(api, tech)
    add_photos(tfactory, wo, 2)
    response = transition(api, wo, "submit")
    photos_missing(response, 2)
    assert work_order_row(tadmin, wo)["status"] == "in_progress"
    add_photos(tfactory, wo, 3)
    after = transition(api, wo, "submit")
    assert (after.status_code, error_of(after)["code"]) == (422, "signature_missing")


def test_submit_after_signing_checks_the_photos_again(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    wo, tech = no_template_wo(tadmin, photos=0)
    as_user(api, tech)
    sign_work_order(tfactory, wo)  # firma con 3 fotos
    delete_photos(
        tadmin, wo, keep=2
    )  # p. ej. se quitaron con el bloque abierto por una subsanación
    photos_missing(transition(api, wo, "submit"), 2)
    add_photos(tfactory, wo, 3)
    assert transition(api, wo, "submit").status_code == 200


def test_checklist_is_checked_before_the_photos_on_submit(api: TestClient, tadmin: Engine) -> None:
    wo, _ = ready(tadmin, api, complete=False, photos=0)
    response = transition(api, wo, "submit")
    assert (response.status_code, error_of(response)["code"]) == (422, "checklist_incomplete")


# ---- Approve -----------------------------------------------------------------------------


def approve_as_manager(api: TestClient, admin: Engine, wo: str) -> Any:
    as_user(api, new_user(admin, MANAGER))
    return transition(api, wo, "approve")


def test_approve_without_enough_photos_is_422_and_changes_nothing(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    wo, _ = make_approvable(api, tadmin, tfactory, template=False)
    delete_photos(tadmin, wo, keep=2)
    response = approve_as_manager(api, tadmin, wo)
    photos_missing(response, 2)
    row = work_order_row(tadmin, wo)
    assert row["status"] == "pending_approval" and row["closed_at"] is None
    assert [a for a in audit_rows(tadmin, wo) if a["action_type"].startswith("transition")] == []


def test_approve_checks_photos_before_the_signature(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    wo, _ = make_approvable(api, tadmin, tfactory, template=False, signed=False, photos=0)
    photos_missing(approve_as_manager(api, tadmin, wo), 0)


def test_approve_checks_the_checklist_before_the_photos(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    wo, _ = make_approvable(api, tadmin, tfactory, complete=False)
    delete_photos(tadmin, wo, keep=0)
    response = approve_as_manager(api, tadmin, wo)
    assert (response.status_code, error_of(response)["code"]) == (422, "checklist_incomplete")


def test_approve_with_everything_is_200(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    wo, _ = make_approvable(api, tadmin, tfactory, template=False)
    assert approve_as_manager(api, tadmin, wo).status_code == 200
