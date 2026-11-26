"""Aprobar (T9) genera y guarda el informe en la misma transacción (S8, fase A).

BD real (testcontainers), almacenamiento en memoria y, salvo donde se dice, renderizador falso.
Si falla cualquier paso, la OT sigue en `pending_approval`, sin fila en `wo_report` ni objeto.
"""

import hashlib
import logging
import re
import threading
import uuid
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.orm import Session, sessionmaker

from aeris.evidence.storage import get_storage
from aeris.reports import service
from aeris.reports.model import ReportData, ReportImages
from tests.conftest import TENANT_A, TENANT_B
from tests.test_auth_http import error_of, make_client
from tests.test_report_service import FakeRenderer, SpyStorage, make_signed_wo
from tests.wo_helpers import MANAGER, as_user, audit_rows, new_user, transition, work_order_row

KEY = re.compile(
    rf"{TENANT_A}/reports/[0-9a-f]{{8}}-[0-9a-f]{{4}}-4[0-9a-f]{{3}}-[0-9a-f]{{4}}-"
    r"[0-9a-f]{12}\.pdf"
)


class TypedStorage(SpyStorage):
    def __init__(self) -> None:
        super().__init__()
        self.content_types: dict[str, str] = {}

    def put(self, key: str, data: bytes, content_type: str) -> None:
        super().put(key, data, content_type)
        self.content_types[key] = content_type


@pytest.fixture
def storage() -> TypedStorage:
    return TypedStorage()


@pytest.fixture
def renderer() -> FakeRenderer:
    return FakeRenderer()


def use_fakes(client: TestClient, storage: Any, renderer: Any) -> None:
    overrides = client.app.dependency_overrides  # type: ignore[attr-defined]
    overrides[get_storage] = lambda: storage
    overrides[service.get_report_renderer] = lambda: renderer


@pytest.fixture
def ready(
    api: TestClient,
    tadmin: Engine,
    tfactory: sessionmaker[Session],
    storage: TypedStorage,
    renderer: FakeRenderer,
) -> tuple[str, dict[str, str], dict[str, str]]:
    """OT firmada en `pending_approval`; la sesión queda como un gerente. (ot, técnico, gerente)."""
    wo, tech, _ = make_signed_wo(api, tadmin, tfactory, storage)
    manager = new_user(tadmin, MANAGER)
    use_fakes(api, storage, renderer)
    as_user(api, manager)
    return wo, tech, manager


def report_rows(admin: Engine, wo: str) -> list[Any]:
    with admin.connect() as conn:
        query = text("SELECT * FROM wo_report WHERE work_order_id = :w")
        return list(conn.execute(query, {"w": wo}).mappings())


def report_objects(storage: TypedStorage) -> list[str]:
    return [k for k in storage.objects if "/reports/" in k]


def assert_not_approved(admin: Engine, wo: str, storage: TypedStorage) -> None:
    row = work_order_row(admin, wo)
    assert (row["status"], row["closed_at"], row["approved_by"]) == (
        "pending_approval",
        None,
        None,
    )
    assert report_rows(admin, wo) == []
    assert report_objects(storage) == []
    assert not [r for r in audit_rows(admin, wo) if r["action_type"] == "transition.approve"]


def approve_audit(admin: Engine, wo: str) -> list[Any]:
    return [r for r in audit_rows(admin, wo) if r["action_type"] == "transition.approve"]


@contextmanager
def failing_trigger(admin: Engine, table: str, when: str, *, at_commit: bool) -> Iterator[None]:
    """Trigger que falla al insertar. Con `at_commit` es diferido: falla en el COMMIT."""
    kind = "CONSTRAINT TRIGGER" if at_commit else "TRIGGER"
    moment = "AFTER INSERT" if at_commit else "BEFORE INSERT"
    deferred = " DEFERRABLE INITIALLY DEFERRED" if at_commit else ""
    with admin.begin() as conn:
        conn.execute(
            text(
                "CREATE FUNCTION wo_test_fail() RETURNS trigger LANGUAGE plpgsql AS "
                "$$ BEGIN RAISE EXCEPTION 'fallo de prueba'; END $$"
            )
        )
        conn.execute(
            text(
                f"CREATE {kind} wo_test_fail {moment} ON {table}{deferred} "
                f"FOR EACH ROW WHEN ({when}) EXECUTE FUNCTION wo_test_fail()"
            )
        )
    try:
        yield
    finally:
        with admin.begin() as conn:
            conn.execute(text(f"DROP TRIGGER wo_test_fail ON {table}"))
            conn.execute(text("DROP FUNCTION wo_test_fail()"))


# --- Camino feliz ------------------------------------------------------------------------------


def test_approve_stores_one_report_with_server_key_and_matching_hash(
    api: TestClient, tadmin: Engine, ready: Any, storage: TypedStorage, renderer: FakeRenderer
) -> None:
    wo, _, manager = ready
    response = transition(api, wo, "approve")
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "completed"

    (report,) = report_rows(tadmin, wo)
    (key,) = report_objects(storage)
    assert KEY.fullmatch(key) and report["storage_key"] == key
    assert storage.content_types[key] == "application/pdf"
    assert report["sha256"] == hashlib.sha256(storage.objects[key]).hexdigest()
    assert report["size_bytes"] == len(storage.objects[key])
    assert report["kind"] == "final" and str(report["tenant_id"]) == TENANT_A
    assert str(report["generated_by"]) == manager["id"]

    row = work_order_row(tadmin, wo)
    assert str(row["approved_by"]) == manager["id"]
    ((data, _),) = renderer.calls
    # La fecha impresa, la guardada en wo_report y el cierre de la OT son la misma.
    assert data.approved_at == row["closed_at"] == report["generated_at"]
    assert data.changed_after_signature is False


def test_approve_audits_the_report_inside_the_single_transition_row(
    api: TestClient, tadmin: Engine, ready: Any
) -> None:
    wo, _, manager = ready
    assert transition(api, wo, "approve").status_code == 200
    (report,) = report_rows(tadmin, wo)
    (audit,) = approve_audit(tadmin, wo)
    assert audit["delta_payload"]["report"] == {
        "id": str(report["id"]),
        "sha256": report["sha256"],
        "size_bytes": report["size_bytes"],
    }
    assert audit["delta_payload"]["changed"]["approved_by"] == {
        "from": None,
        "to": manager["id"],
    }
    assert "storage_key" not in str(audit["delta_payload"])


def test_approve_with_the_real_renderer_stores_a_pdf(
    api: TestClient, tadmin: Engine, ready: Any, storage: TypedStorage
) -> None:
    wo, _, _ = ready
    del api.app.dependency_overrides[service.get_report_renderer]  # type: ignore[attr-defined]
    assert transition(api, wo, "approve").status_code == 200
    (key,) = report_objects(storage)
    assert storage.objects[key].startswith(b"%PDF")


def test_request_fix_generates_no_report(
    api: TestClient, tadmin: Engine, ready: Any, storage: TypedStorage, renderer: FakeRenderer
) -> None:
    wo, _, _ = ready
    body = {"reason": "Revisar lecturas.", "unlocked_blocks": ["measurements"]}
    assert transition(api, wo, "request-fix", body).status_code == 200
    assert report_rows(tadmin, wo) == [] and renderer.calls == []
    assert report_objects(storage) == []


# --- Fallos: nada a medias ---------------------------------------------------------------------


def test_tampered_signature_is_409_logged_and_changes_nothing(
    api: TestClient,
    tadmin: Engine,
    ready: Any,
    storage: TypedStorage,
    renderer: FakeRenderer,
    caplog: pytest.LogCaptureFixture,
) -> None:
    wo, _, _ = ready
    with tadmin.begin() as conn:  # como propietario, con los CHECK de hash satisfechos
        stored = conn.execute(
            text("SELECT snapshot FROM wo_signature WHERE work_order_id = :w"), {"w": wo}
        ).scalar_one()
        spaced = stored.replace(",", ", ", 1)
        conn.execute(
            text(
                "UPDATE wo_signature SET snapshot = :s, snapshot_sha256 = :h "
                "WHERE work_order_id = :w"
            ),
            {"s": spaced, "h": hashlib.sha256(spaced.encode()).hexdigest(), "w": wo},
        )
    caplog.set_level(logging.WARNING, logger="aeris.reports.service")
    response = transition(api, wo, "approve")
    assert response.status_code == 409, response.text
    error = response.json()["error"]
    assert (error["code"], error["integrity_code"]) == (
        "signature_integrity_error",
        "not_canonical",
    )
    assert renderer.calls == [] and storage.put_calls == []
    assert [r.event for r in caplog.records if r.name == "aeris.reports.service"] == [  # type: ignore[attr-defined]
        "report.blocked"
    ]
    assert_not_approved(tadmin, wo, storage)


def test_render_failure_is_500_without_detail_and_changes_nothing(
    api: TestClient, tadmin: Engine, ready: Any, storage: TypedStorage
) -> None:
    wo, _, _ = ready

    def broken(data: ReportData, images: ReportImages) -> bytes:
        raise RuntimeError("detalle interno")

    use_fakes(api, storage, broken)
    response = transition(api, wo, "approve")
    assert response.status_code == 500, response.text
    assert error_of(response)["code"] == "report_generation_failed"
    assert response.json()["error"]["request_id"] and "detalle interno" not in response.text
    assert storage.put_calls == []
    assert_not_approved(tadmin, wo, storage)


@pytest.mark.parametrize("operation", ["fail_get", "fail_put"])
def test_storage_failure_is_503_and_changes_nothing(
    api: TestClient, tadmin: Engine, ready: Any, storage: TypedStorage, operation: str
) -> None:
    wo, _, _ = ready
    setattr(storage, operation, True)
    response = transition(api, wo, "approve")
    assert response.status_code == 503, response.text
    assert error_of(response)["code"] == "storage_unavailable"
    assert_not_approved(tadmin, wo, storage)


def test_failed_audit_uploads_nothing(
    api: TestClient, tadmin: Engine, ready: Any, storage: TypedStorage
) -> None:
    wo, _, _ = ready
    with failing_trigger(tadmin, "audit_log", f"NEW.entity_id = '{wo}'", at_commit=False):
        response = transition(api, wo, "approve")
    assert response.status_code == 500
    assert storage.put_calls == []  # la subida es el último paso antes del commit
    assert_not_approved(tadmin, wo, storage)


def test_failed_commit_removes_the_uploaded_object(
    api: TestClient, tadmin: Engine, ready: Any, storage: TypedStorage
) -> None:
    wo, _, _ = ready
    with failing_trigger(tadmin, "wo_report", f"NEW.work_order_id = '{wo}'", at_commit=True):
        response = transition(api, wo, "approve")
    assert response.status_code == 500
    assert error_of(response)["code"] == "internal_error"
    assert len(storage.put_calls) == 1 and storage.delete_calls == storage.put_calls
    assert_not_approved(tadmin, wo, storage)


def test_failed_commit_and_failed_delete_logs_the_orphan(
    api: TestClient,
    tadmin: Engine,
    ready: Any,
    storage: TypedStorage,
    caplog: pytest.LogCaptureFixture,
) -> None:
    wo, _, _ = ready
    storage.fail_delete = True
    caplog.set_level(logging.WARNING)
    with failing_trigger(tadmin, "wo_report", f"NEW.work_order_id = '{wo}'", at_commit=True):
        response = transition(api, wo, "approve")
    assert response.status_code == 500
    assert [r.getMessage() for r in caplog.records].count(
        "Objeto huérfano en el almacenamiento"
    ) == 1
    assert report_rows(tadmin, wo) == []


def test_retry_after_a_failure_creates_exactly_one_report(
    api: TestClient, tadmin: Engine, ready: Any, storage: TypedStorage
) -> None:
    wo, _, _ = ready
    storage.fail_put = True
    assert transition(api, wo, "approve").status_code == 503
    storage.fail_put = False
    assert transition(api, wo, "approve").status_code == 200
    assert len(report_rows(tadmin, wo)) == 1 and len(report_objects(storage)) == 1
    assert transition(api, wo, "approve").status_code == 409
    assert len(report_objects(storage)) == 1


def test_two_concurrent_approvals_generate_one_report(
    api: TestClient,
    tadmin: Engine,
    tfactory: sessionmaker[Session],
    ready: Any,
    storage: TypedStorage,
    renderer: FakeRenderer,
) -> None:
    wo, _, _ = ready
    clients = [make_client(tfactory), make_client(tfactory)]
    for client in clients:
        use_fakes(client, storage, renderer)
        as_user(client, new_user(tadmin, MANAGER))
    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda c: transition(c, wo, "approve").status_code, clients))
    finally:
        for client in clients:
            client.close()
    assert sorted(results) == [200, 409]
    assert len(renderer.calls) == 1
    assert len(report_rows(tadmin, wo)) == 1 and len(report_objects(storage)) == 1


# --- Límite de generaciones simultáneas --------------------------------------------------------


def test_the_limit_is_two_generations_with_a_five_second_wait() -> None:
    assert (service.MAX_CONCURRENT_REPORTS, service.SLOT_WAIT_SECONDS) == (2, 5.0)


def test_busy_slots_are_503_report_busy_and_change_nothing(
    api: TestClient,
    tadmin: Engine,
    ready: Any,
    storage: TypedStorage,
    renderer: FakeRenderer,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    wo, _, _ = ready
    busy = threading.BoundedSemaphore(1)
    assert busy.acquire(blocking=False)
    monkeypatch.setattr(service, "_slots", busy)
    monkeypatch.setattr(service, "SLOT_WAIT_SECONDS", 0.05)
    response = transition(api, wo, "approve")
    assert response.status_code == 503, response.text
    assert error_of(response)["code"] == "report_busy"
    assert renderer.calls == [] and storage.put_calls == []
    assert_not_approved(tadmin, wo, storage)
    busy.release()
    assert transition(api, wo, "approve").status_code == 200


def test_the_slot_is_released_after_a_failure(
    api: TestClient,
    ready: Any,
    storage: TypedStorage,
    renderer: FakeRenderer,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    wo, _, _ = ready
    monkeypatch.setattr(service, "_slots", threading.BoundedSemaphore(1))
    monkeypatch.setattr(service, "SLOT_WAIT_SECONDS", 0.05)

    def broken(data: ReportData, images: ReportImages) -> bytes:
        raise RuntimeError("x")

    use_fakes(api, storage, broken)
    assert transition(api, wo, "approve").status_code == 500
    use_fakes(api, storage, renderer)
    assert transition(api, wo, "approve").status_code == 200


# --- Permisos y aislamiento: nadie más genera nada ---------------------------------------------


@pytest.mark.parametrize(
    ("actor", "status"),
    [("anonymous", 401), ("assigned_technician", 403), ("other_tenant_manager", 404)],
)
def test_only_a_manager_of_the_company_generates_a_report(
    api: TestClient,
    tadmin: Engine,
    ready: Any,
    storage: TypedStorage,
    renderer: FakeRenderer,
    actor: str,
    status: int,
) -> None:
    wo, tech, _ = ready
    if actor == "anonymous":
        api.cookies.clear()
    elif actor == "assigned_technician":
        as_user(api, tech)
    else:
        as_user(api, new_user(tadmin, MANAGER, tenant=TENANT_B))
    reads_before = len(storage.get_calls)
    response = transition(api, wo, "approve")
    assert response.status_code == status, response.text
    assert renderer.calls == [] and storage.put_calls == []
    assert len(storage.get_calls) == reads_before
    assert_not_approved(tadmin, wo, storage)


# --- Contrato ----------------------------------------------------------------------------------


def test_openapi_documents_the_new_approve_errors(api: TestClient) -> None:
    spec = api.get("/openapi.json").json()
    path = "/api/v1/work-orders/{work_order_id}/transitions/approve"
    responses = spec["paths"][path]["post"]["responses"]
    assert "signature_integrity_error" in responses["409"]["description"]
    assert "invalid_transition" in responses["409"]["description"]
    assert "report_generation_failed" in responses["500"]["description"]
    assert "storage_unavailable" in responses["503"]["description"]
    assert "report_busy" in responses["503"]["description"]


def test_unknown_work_order_is_404(api: TestClient, ready: Any, renderer: FakeRenderer) -> None:
    response = transition(api, str(uuid.uuid4()), "approve")
    assert response.status_code == 404 and renderer.calls == []
