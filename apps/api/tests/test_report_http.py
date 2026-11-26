"""GET /work-orders/{id}/report: descarga del informe por rol y empresa (S8, fase B).

BD real (testcontainers) y almacenamiento en memoria. El informe se crea aprobando por la API.
Admin y gerente de la empresa, o el técnico asignado, y siempre con la OT finalizada.
"""

import hashlib
import logging
import uuid
from dataclasses import dataclass
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.orm import Session, sessionmaker

from aeris.evidence.storage import get_storage
from aeris.reports import service
from tests.checklist_helpers import TECH
from tests.conftest import TENANT_A, TENANT_B
from tests.report_helpers import pdf_text
from tests.test_approve_report import failing_trigger
from tests.test_auth_http import error_of
from tests.test_report_service import FakeRenderer, SpyStorage, make_signed_wo
from tests.wo_helpers import (
    ADMIN,
    MANAGER,
    MANAGER_TECH,
    PATH,
    as_user,
    audit_rows,
    insert_work_order,
    make_site,
    new_user,
    transition,
)


@dataclass
class Approved:
    wo: str
    technician: dict[str, str]
    key: str
    pdf: bytes


@pytest.fixture
def storage() -> SpyStorage:
    return SpyStorage()


def approve(
    api: TestClient,
    admin: Engine,
    factory: sessionmaker[Session],
    storage: SpyStorage,
    *,
    real_renderer: bool = False,
) -> Approved:
    wo, tech, _ = make_signed_wo(api, admin, factory, storage)
    overrides = api.app.dependency_overrides  # type: ignore[attr-defined]
    overrides[get_storage] = lambda: storage
    if real_renderer:
        del overrides[service.get_report_renderer]
    else:
        fake = FakeRenderer()
        overrides[service.get_report_renderer] = lambda: fake
    as_user(api, new_user(admin, MANAGER))
    assert transition(api, wo, "approve").status_code == 200
    (key,) = [k for k in storage.objects if "/reports/" in k]
    storage.get_calls.clear()
    return Approved(wo, tech, key, storage.objects[key])


@pytest.fixture
def approved(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session], storage: SpyStorage
) -> Approved:
    return approve(api, tadmin, tfactory, storage)


def download(api: TestClient, wo: str) -> Any:
    return api.get(f"{PATH}/{wo}/report")


def download_audit(admin: Engine, wo: str) -> list[Any]:
    return [r for r in audit_rows(admin, wo) if r["action_type"] == "report.download"]


def assert_refused(
    response: Any, status: int, code: str, admin: Engine, wo: str, report: bytes
) -> None:
    assert (response.status_code, error_of(response)["code"]) == (status, code), response.text
    assert response.headers["content-type"] == "application/json"
    assert report not in response.content
    assert "content-disposition" not in response.headers
    assert download_audit(admin, wo) == []


# --- Quién puede descargar ---------------------------------------------------------------------


@pytest.mark.parametrize("roles", [ADMIN, MANAGER, MANAGER_TECH, "assigned_technician"])
def test_allowed_roles_download_the_stored_bytes(
    api: TestClient, tadmin: Engine, approved: Approved, roles: str
) -> None:
    user = approved.technician if roles == "assigned_technician" else new_user(tadmin, roles)
    as_user(api, user)
    response = download(api, approved.wo)
    assert response.status_code == 200, response.text
    assert response.content == approved.pdf
    assert hashlib.sha256(response.content).hexdigest() == hashlib.sha256(approved.pdf).hexdigest()


def test_headers_are_fixed_and_the_file_name_has_only_the_work_order_number(
    api: TestClient, approved: Approved
) -> None:
    response = download(api, approved.wo)
    number = uuid.UUID(approved.wo).hex[:8].upper()
    assert response.headers["content-type"] == "application/pdf"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["cache-control"] == "private, no-store"
    assert response.headers["content-security-policy"] == "default-src 'none'"
    assert response.headers["content-disposition"] == f'attachment; filename="informe-{number}.pdf"'
    assert response.headers["content-length"] == str(len(approved.pdf))


def test_the_file_name_number_is_the_one_printed_in_the_report(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session], storage: SpyStorage
) -> None:
    done = approve(api, tadmin, tfactory, storage, real_renderer=True)
    response = download(api, done.wo)
    name = response.headers["content-disposition"].split('filename="')[1].rstrip('"')
    number = name.removeprefix("informe-").removesuffix(".pdf")
    assert len(number) == 8 and number in pdf_text(response.content)


def test_anonymous_is_401_and_nothing_is_read(
    api: TestClient, tadmin: Engine, approved: Approved, storage: SpyStorage
) -> None:
    api.cookies.clear()
    response = download(api, approved.wo)
    assert response.status_code == 401
    assert approved.pdf not in response.content
    assert storage.get_calls == [] and download_audit(tadmin, approved.wo) == []


def test_a_technician_only_sees_the_report_of_their_own_work_orders(
    api: TestClient, tadmin: Engine, approved: Approved, storage: SpyStorage
) -> None:
    other = new_user(tadmin, TECH)
    as_user(api, other)
    response = download(api, approved.wo)
    assert_refused(response, 404, "work_order_not_found", tadmin, approved.wo, approved.pdf)
    assert storage.get_calls == []


@pytest.mark.parametrize("roles", [ADMIN, MANAGER, MANAGER_TECH, TECH])
def test_another_company_gets_404_and_nothing_is_read(
    api: TestClient, tadmin: Engine, approved: Approved, storage: SpyStorage, roles: str
) -> None:
    as_user(api, new_user(tadmin, roles, tenant=TENANT_B))
    response = download(api, approved.wo)
    assert_refused(response, 404, "work_order_not_found", tadmin, approved.wo, approved.pdf)
    assert storage.get_calls == []


# --- Solo OT finalizada y con informe ----------------------------------------------------------


@pytest.mark.parametrize("actor", ["manager", "assigned_technician"])
def test_a_report_of_a_work_order_not_completed_is_not_served(
    api: TestClient, tadmin: Engine, approved: Approved, storage: SpyStorage, actor: str
) -> None:
    with tadmin.begin() as conn:  # por la API no se llega a este estado: defensa explícita
        conn.execute(
            text("UPDATE work_order SET status = 'pending_approval' WHERE id = :i"),
            {"i": approved.wo},
        )
    if actor == "assigned_technician":
        as_user(api, approved.technician)
    response = download(api, approved.wo)
    assert_refused(response, 404, "report_not_found", tadmin, approved.wo, approved.pdf)
    assert storage.get_calls == []


def test_completed_work_order_without_report_is_404(
    api: TestClient, tadmin: Engine, storage: SpyStorage
) -> None:
    wo = insert_work_order(tadmin, make_site(tadmin), status="completed")  # anterior a S8
    api.app.dependency_overrides[get_storage] = lambda: storage  # type: ignore[attr-defined]
    as_user(api, new_user(tadmin, MANAGER))
    response = download(api, wo)
    assert (response.status_code, error_of(response)["code"]) == (404, "report_not_found")
    assert storage.get_calls == []


def test_unknown_work_order_is_404(api: TestClient, approved: Approved) -> None:
    response = download(api, str(uuid.uuid4()))
    assert (response.status_code, error_of(response)["code"]) == (404, "work_order_not_found")


# --- Integridad y almacenamiento ---------------------------------------------------------------


@pytest.mark.parametrize("change", ["other_bytes", "truncated", "appended"])
def test_an_altered_file_is_500_and_never_served(
    api: TestClient,
    tadmin: Engine,
    approved: Approved,
    storage: SpyStorage,
    caplog: pytest.LogCaptureFixture,
    change: str,
) -> None:
    altered = {
        "other_bytes": b"%PDF-otro-contenido",
        "truncated": approved.pdf[:-1],
        "appended": approved.pdf + b"x",
    }[change]
    storage.objects[approved.key] = altered
    caplog.set_level(logging.ERROR, logger="aeris.reports.service")
    response = download(api, approved.wo)
    assert_refused(response, 500, "report_integrity_error", tadmin, approved.wo, altered)
    (record,) = [r for r in caplog.records if r.name == "aeris.reports.service"]
    assert record.event == "report.integrity_failed"  # type: ignore[attr-defined]
    assert approved.key not in repr(record.__dict__)


@pytest.mark.parametrize("failure", ["down", "missing_object"])
def test_storage_failure_is_503_and_not_audited(
    api: TestClient, tadmin: Engine, approved: Approved, storage: SpyStorage, failure: str
) -> None:
    if failure == "down":
        storage.fail_get = True
    else:
        del storage.objects[approved.key]
    response = download(api, approved.wo)
    assert_refused(response, 503, "storage_unavailable", tadmin, approved.wo, approved.pdf)


def test_only_the_report_object_is_read(
    api: TestClient, approved: Approved, storage: SpyStorage
) -> None:
    assert download(api, approved.wo).status_code == 200
    assert storage.get_calls == [approved.key]


# --- Auditoría ---------------------------------------------------------------------------------


def test_each_download_is_audited_with_its_user_and_no_content(
    api: TestClient, tadmin: Engine, approved: Approved
) -> None:
    manager = new_user(tadmin, MANAGER)
    as_user(api, manager)
    assert download(api, approved.wo).status_code == 200
    as_user(api, approved.technician)
    assert download(api, approved.wo).status_code == 200
    rows = download_audit(tadmin, approved.wo)
    assert [str(r["user_id"]) for r in rows] == [manager["id"], approved.technician["id"]]
    assert all(str(r["tenant_id"]) == TENANT_A for r in rows)
    with tadmin.connect() as conn:
        report = (
            conn.execute(
                text("SELECT id, sha256 FROM wo_report WHERE work_order_id = :w"),
                {"w": approved.wo},
            )
            .mappings()
            .one()
        )
    assert [r["delta_payload"] for r in rows] == [
        {"report_id": str(report["id"]), "sha256": report["sha256"]}
    ] * 2


def test_if_the_audit_fails_the_report_is_not_served(
    api: TestClient, tadmin: Engine, approved: Approved
) -> None:
    when = f"NEW.entity_id = '{approved.wo}'"
    with failing_trigger(tadmin, "audit_log", when, at_commit=False):
        response = download(api, approved.wo)
    assert_refused(response, 500, "internal_error", tadmin, approved.wo, approved.pdf)


# --- Contrato ----------------------------------------------------------------------------------


def test_openapi_documents_the_download(api: TestClient) -> None:
    spec = api.get("/openapi.json").json()
    operation = spec["paths"]["/api/v1/work-orders/{work_order_id}/report"]
    assert list(operation) == ["get"]
    responses = operation["get"]["responses"]
    assert "application/pdf" in responses["200"]["content"]
    assert "work_order_not_found" in responses["404"]["description"]
    assert "report_not_found" in responses["404"]["description"]
    assert "report_integrity_error" in responses["500"]["description"]
    assert "storage_unavailable" in responses["503"]["description"]
    assert {"401", "403"} <= set(responses)
