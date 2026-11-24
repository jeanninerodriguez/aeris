"""Generación del informe (S8 paso 4) con BD real (testcontainers) y almacenamiento en memoria.

`generate_report` verifica la firma guardada ANTES de leer fotos o renderizar, recodifica las
imágenes, detecta los cambios posteriores a la firma con la MISMA función que sella la firma y
devuelve el PDF con su SHA-256. No sube nada ni toca la OT (eso es el paso 5). El renderizador se
inyecta: los tests que no miran el PDF usan uno falso.
"""

import hashlib
import logging
import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from sqlalchemy import Engine, insert, select, text
from sqlalchemy.orm import Session, sessionmaker
from weasyprint.urls import FatalURLFetchingError

from aeris.errors import ApiError
from aeris.models import WoPhoto, WorkOrder
from aeris.reports import service
from aeris.reports.model import ReportData, ReportImages
from aeris.signatures import service as signature_service
from aeris.signatures.verify import SignatureIntegrityError
from tests.checklist_helpers import ITEMS, TECH, answer, put, split_site
from tests.conftest import TENANT_A
from tests.photo_helpers import MemoryStorage
from tests.report_helpers import ASSETS, DRIFT_NOTICE, UNAVAILABLE, jpeg, pdf_text
from tests.wo_helpers import as_user, insert_work_order, new_user, sign_work_order

VALUES = {"supply_air_temp_c": 12, "return_air_temp_c": 24, "air_speed_ms": 2.5}
APPROVED_AT = datetime(2026, 11, 25, 8, 5, tzinfo=UTC)


class SpyStorage(MemoryStorage):
    def __init__(self) -> None:
        super().__init__()
        self.get_calls: list[str] = []

    def get(self, key: str) -> bytes:
        self.get_calls.append(key)
        return super().get(key)


class FakeRenderer:
    """Renderizador falso: no usa WeasyPrint; guarda lo que recibe."""

    def __init__(self) -> None:
        self.calls: list[tuple[ReportData, ReportImages]] = []

    def __call__(self, data: ReportData, images: ReportImages) -> bytes:
        self.calls.append((data, images))
        return b"%PDF-falso"


def make_signed_wo(
    api: Any,
    admin: Engine,
    factory: sessionmaker[Session],
    storage: SpyStorage,
    *,
    photos: int = 3,
) -> tuple[str, dict[str, str], str]:
    """OT en `pending_approval` con checklist, fotos reales en `storage` y firma.

    Devuelve el id, el técnico y un gerente (quien aprobará).
    """
    tech = new_user(admin, TECH)
    site = split_site(admin)
    wo = insert_work_order(admin, site, status="in_progress", technician=tech["id"])
    as_user(api, tech)
    assert put(api, wo, {"answers": [answer(code) for code in ITEMS], **VALUES}).status_code == 200
    with factory() as session:
        session.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TENANT_A})
        for n in range(photos):
            data = jpeg((30 * n + 20, 100, 200))
            photo_id = uuid.uuid4()
            key = f"{TENANT_A}/work-orders/{wo}/photos/{photo_id}.jpg"
            storage.objects[key] = data
            session.execute(
                insert(WoPhoto).values(
                    id=photo_id,
                    tenant_id=uuid.UUID(TENANT_A),
                    work_order_id=uuid.UUID(wo),
                    storage_key=key,
                    sha256=hashlib.sha256(data).hexdigest(),
                    size_bytes=len(data),
                    width=800,
                    height=600,
                    content_type="image/jpeg",
                    captured_at=datetime(2026, 11, 24, 10, 15 + n, tzinfo=UTC),
                    captured_at_source="device",
                    uploaded_by=uuid.UUID(tech["id"]),
                )
            )
        session.commit()
    sign_work_order(factory, wo, photos=0, signer_name="Ana Cliente", signer_role="Titular")
    with admin.begin() as conn:
        conn.execute(
            text("UPDATE work_order SET status = 'pending_approval' WHERE id = :i"), {"i": wo}
        )
    return wo, tech, site.manager


def run(
    factory: sessionmaker[Session],
    wo: str,
    storage: SpyStorage,
    manager: str,
    renderer: Any = None,
) -> service.GeneratedReport:
    with factory() as session:
        session.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TENANT_A})
        work_order = session.scalars(select(WorkOrder).where(WorkOrder.id == uuid.UUID(wo))).one()
        kwargs: dict[str, Any] = {"assets_dir": ASSETS}
        if renderer is not None:
            kwargs["renderer"] = renderer
        return service.generate_report(
            session,
            storage,
            work_order,
            approver_id=uuid.UUID(manager),
            approved_at=APPROVED_AT,
            **kwargs,
        )


@pytest.fixture
def storage() -> SpyStorage:
    return SpyStorage()


def test_generates_a_pdf_with_sha256_and_real_content(
    api: Any, tadmin: Engine, tfactory: sessionmaker[Session], storage: SpyStorage
) -> None:
    wo, _, manager = make_signed_wo(api, tadmin, tfactory, storage)
    report = run(tfactory, wo, storage, manager)
    assert report.pdf.startswith(b"%PDF")
    assert report.sha256 == hashlib.sha256(report.pdf).hexdigest()
    assert report.size_bytes == len(report.pdf)
    content = pdf_text(report.pdf)
    assert "Ana Cliente" in content and "Aprobado por" in content and "25/11/2026 09:05" in content
    assert "Filtros de aire" in content and "12,00 °C" in content
    assert UNAVAILABLE not in content
    assert DRIFT_NOTICE not in content


def test_renderer_receives_sealed_facts_and_recoded_images(
    api: Any, tadmin: Engine, tfactory: sessionmaker[Session], storage: SpyStorage
) -> None:
    wo, _, manager = make_signed_wo(api, tadmin, tfactory, storage)
    fake = FakeRenderer()
    report = run(tfactory, wo, storage, manager, renderer=fake)
    assert report.pdf == b"%PDF-falso"
    assert report.sha256 == hashlib.sha256(b"%PDF-falso").hexdigest()
    ((data, images),) = fake.calls
    assert data.signature.signer_name == "Ana Cliente"
    assert data.technician_name == "Nombre Ficticio"  # nombre fijo de `make_user`
    assert data.approved_at == APPROVED_AT and data.changed_after_signature is False
    assert len(data.photos) == 3 and len(data.checklist) == len(ITEMS)
    assert [p.captured_at for p in data.photos] == sorted(p.captured_at for p in data.photos)
    for photo in data.photos:
        recoded = images.photos[photo.id]
        assert recoded is not None and recoded[:2] == b"\xff\xd8"
    assert images.signature is not None and images.signature.startswith(b"\x89PNG")


def test_snapshot_hash_in_the_report_is_the_stored_one(
    api: Any, tadmin: Engine, tfactory: sessionmaker[Session], storage: SpyStorage
) -> None:
    wo, _, manager = make_signed_wo(api, tadmin, tfactory, storage)
    fake = FakeRenderer()
    run(tfactory, wo, storage, manager, renderer=fake)
    with tadmin.connect() as conn:
        stored = conn.execute(
            text("SELECT snapshot_sha256 FROM wo_signature WHERE work_order_id = :w"), {"w": wo}
        ).scalar_one()
    assert fake.calls[0][0].signature.snapshot_sha256 == stored


# --- Verificación de la firma (4.17.5) ---------------------------------------------------------


@pytest.mark.parametrize(
    "code", ["not_canonical", "snapshot_hash_mismatch", "png_hash_mismatch", "uuid_not_canonical"]
)
def test_integrity_failure_blocks_everything(
    api: Any,
    tadmin: Engine,
    tfactory: sessionmaker[Session],
    storage: SpyStorage,
    monkeypatch: pytest.MonkeyPatch,
    code: str,
) -> None:
    wo, _, manager = make_signed_wo(api, tadmin, tfactory, storage)

    def broken(*args: object, **kwargs: object) -> None:
        raise SignatureIntegrityError(code)

    monkeypatch.setattr(service, "verify_stored_signature", broken)
    fake = FakeRenderer()
    with pytest.raises(ApiError) as exc:
        run(tfactory, wo, storage, manager, renderer=fake)
    assert (exc.value.status_code, exc.value.code) == (409, "signature_integrity_error")
    assert exc.value.extra == {"integrity_code": code}
    assert storage.get_calls == [] and fake.calls == []  # ni fotos ni render


def test_a_tampered_but_hash_consistent_snapshot_is_detected(
    api: Any, tadmin: Engine, tfactory: sessionmaker[Session], storage: SpyStorage
) -> None:
    wo, _, manager = make_signed_wo(api, tadmin, tfactory, storage)
    with tadmin.begin() as conn:  # como propietario, con los CHECK de hash satisfechos
        stored = conn.execute(
            text("SELECT snapshot FROM wo_signature WHERE work_order_id = :w"), {"w": wo}
        ).scalar_one()
        spaced = stored.replace(",", ", ", 1)  # mismo JSON, ya no canónico
        conn.execute(
            text(
                "UPDATE wo_signature SET snapshot = :s, snapshot_sha256 = :h "
                "WHERE work_order_id = :w"
            ),
            {"s": spaced, "h": hashlib.sha256(spaced.encode()).hexdigest(), "w": wo},
        )
    fake = FakeRenderer()
    with pytest.raises(ApiError) as exc:
        run(tfactory, wo, storage, manager, renderer=fake)
    assert exc.value.code == "signature_integrity_error"
    assert exc.value.extra == {"integrity_code": "not_canonical"}
    assert fake.calls == []


def test_work_order_without_signature_is_422(
    api: Any, tadmin: Engine, tfactory: sessionmaker[Session], storage: SpyStorage
) -> None:
    tech = new_user(tadmin, TECH)
    site = split_site(tadmin)
    wo = insert_work_order(tadmin, site, status="pending_approval", technician=tech["id"])
    with pytest.raises(ApiError) as exc:
        run(tfactory, wo, storage, site.manager)
    assert (exc.value.status_code, exc.value.code) == (422, "signature_missing")


# --- Imágenes ----------------------------------------------------------------------------------


def test_photo_with_changed_bytes_shows_the_marker_and_logs_without_personal_data(
    api: Any,
    tadmin: Engine,
    tfactory: sessionmaker[Session],
    storage: SpyStorage,
    caplog: pytest.LogCaptureFixture,
) -> None:
    wo, _, manager = make_signed_wo(api, tadmin, tfactory, storage)
    key = sorted(storage.objects)[0]
    storage.objects[key] = jpeg((1, 2, 3))  # otros bytes: el hash guardado ya no coincide
    caplog.set_level(logging.WARNING, logger="aeris.reports.images")
    report = run(tfactory, wo, storage, manager)
    assert pdf_text(report.pdf).count(UNAVAILABLE) == 1
    (record,) = [r for r in caplog.records if r.name == "aeris.reports.images"]
    assert record.reason == "hash_mismatch"  # type: ignore[attr-defined]
    assert "Ana Cliente" not in repr(record.__dict__) and key not in repr(record.__dict__)


def test_storage_failure_is_503_and_nothing_is_rendered(
    api: Any, tadmin: Engine, tfactory: sessionmaker[Session], storage: SpyStorage
) -> None:
    wo, _, manager = make_signed_wo(api, tadmin, tfactory, storage)
    storage.fail_get = True
    fake = FakeRenderer()
    with pytest.raises(ApiError) as exc:
        run(tfactory, wo, storage, manager, renderer=fake)
    assert (exc.value.status_code, exc.value.code) == (503, "storage_unavailable")
    assert fake.calls == []


def test_only_this_work_orders_photo_objects_are_read(
    api: Any, tadmin: Engine, tfactory: sessionmaker[Session], storage: SpyStorage
) -> None:
    wo, _, manager = make_signed_wo(api, tadmin, tfactory, storage)
    storage.objects[f"{TENANT_A}/otra-cosa.jpg"] = jpeg()
    run(tfactory, wo, storage, manager)
    assert len(storage.get_calls) == 3
    assert all(f"/work-orders/{wo}/photos/" in k for k in storage.get_calls)


@pytest.mark.parametrize("failure", [RuntimeError("detalle interno"), FatalURLFetchingError("x")])
def test_render_failure_is_a_generic_500_without_internal_detail(
    api: Any,
    tadmin: Engine,
    tfactory: sessionmaker[Session],
    storage: SpyStorage,
    failure: BaseException,
) -> None:
    wo, _, manager = make_signed_wo(api, tadmin, tfactory, storage)

    def broken(data: ReportData, images: ReportImages) -> bytes:
        raise failure

    with pytest.raises(ApiError) as exc:
        run(tfactory, wo, storage, manager, renderer=broken)
    assert (exc.value.status_code, exc.value.code) == (500, "report_generation_failed")
    assert exc.value.extra is None and "detalle" not in str(exc.value.detail)


# --- Cambios posteriores a la firma (M1) -------------------------------------------------------


def test_no_changes_right_after_signing(
    api: Any, tadmin: Engine, tfactory: sessionmaker[Session], storage: SpyStorage
) -> None:
    wo, _, _ = make_signed_wo(api, tadmin, tfactory, storage)
    with tfactory() as session:
        session.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TENANT_A})
        work_order = session.scalars(select(WorkOrder).where(WorkOrder.id == uuid.UUID(wo))).one()
        assert signature_service.has_changes_since_signature(session, work_order) is False


@pytest.mark.parametrize(
    "change",
    [
        "UPDATE wo_checklist_answer SET result = 'incident', observation = 'x' "
        "WHERE work_order_id = :w AND item_code = 'filters'",
        "UPDATE wo_checklist SET supply_air_temp_c = 13 WHERE work_order_id = :w",
        "DELETE FROM wo_photo WHERE id = "
        "(SELECT id FROM wo_photo WHERE work_order_id = :w LIMIT 1)",
    ],
    ids=["respuesta", "medición", "foto borrada"],
)
def test_changes_after_signing_are_detected_and_noted_in_the_pdf(
    api: Any,
    tadmin: Engine,
    tfactory: sessionmaker[Session],
    storage: SpyStorage,
    change: str,
) -> None:
    wo, _, manager = make_signed_wo(api, tadmin, tfactory, storage, photos=4)
    with tadmin.begin() as conn:
        conn.execute(text(change), {"w": wo})
    fake = FakeRenderer()
    run(tfactory, wo, storage, manager, renderer=fake)
    assert fake.calls[0][0].changed_after_signature is True
    assert DRIFT_NOTICE in pdf_text(run(tfactory, wo, storage, manager).pdf)


def test_the_comparison_uses_the_same_snapshot_builder_as_signing(
    api: Any,
    tadmin: Engine,
    tfactory: sessionmaker[Session],
    storage: SpyStorage,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Una sola lógica de instantánea: firmar y comparar pasan por `build_snapshot`."""
    calls: list[str] = []
    real = signature_service.build_snapshot

    def spy(inp: Any) -> dict[str, Any]:
        calls.append("build")
        return real(inp)

    monkeypatch.setattr(signature_service, "build_snapshot", spy)
    wo, _, _ = make_signed_wo(api, tadmin, tfactory, storage)
    assert calls == ["build"]  # al firmar
    with tfactory() as session:
        session.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TENANT_A})
        work_order = session.scalars(select(WorkOrder).where(WorkOrder.id == uuid.UUID(wo))).one()
        signature_service.has_changes_since_signature(session, work_order)
    assert calls == ["build", "build"]  # al comparar
