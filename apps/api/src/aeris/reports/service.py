"""Generación, guardado y lectura del Informe de intervención de una OT.

Orden: firma guardada -> verificación de integridad (4.17.5) -> datos -> ¿cambios posteriores a la
firma? -> fotos del almacenamiento recodificadas (M2) -> render. Si la firma no es íntegra no se
lee ninguna foto ni se renderiza nada. `generate_report` solo produce el PDF y su SHA-256.

Al aprobar (misma transacción que la transición, que hace `work_orders`):
`prepare_final_report` (genera, con 2 huecos como máximo por proceso, e inserta `wo_report`) ->
auditoría de la transición -> `publish_report` (sube el PDF y hace el commit). La subida es el
último paso antes del commit; si el commit falla, se borra el objeto.

Descarga (`read_report`): solo con la OT finalizada y su fila en `wo_report` (404
`report_not_found`); el SHA-256 de lo leído debe ser el guardado (500 `report_integrity_error`, y
no se sirve nada). Quién puede ver la OT lo decide `load_work_order`, antes de llegar aquí.

Errores (`ApiError`, con código estable y sin detalles internos): 422 `signature_missing`; 409
`signature_integrity_error` (con `integrity_code`); 503 `storage_unavailable` (cualquier fallo al
leer una foto o al subir el PDF: se reintenta, no se imprime «Imagen no disponible» por una
caída); 503 `report_busy` (sin hueco tras la espera); 500 `report_generation_failed` (fallo del
render). El log lleva códigos e ids, nunca datos personales.
"""

import hashlib
import logging
import threading
import uuid
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from functools import partial
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session, undefer
from weasyprint.urls import FatalURLFetchingError

from aeris.checklists.service import get_checklist
from aeris.errors import ApiError
from aeris.evidence.service import discard_object
from aeris.evidence.storage import Storage, StorageError
from aeris.models import (
    AppUser,
    Customer,
    Equipment,
    Installation,
    Tenant,
    WoEquipment,
    WoPhoto,
    WoReport,
    WorkOrder,
    WoSignature,
)
from aeris.reports.images import recode_photo, recode_signature
from aeris.reports.model import (
    ChecklistLine,
    CompanyData,
    CustomerData,
    EquipmentData,
    InstallationData,
    MeasurementLine,
    PhotoData,
    ReportData,
    ReportImages,
    SignatureData,
)
from aeris.reports.render import render_pdf
from aeris.signatures.service import has_changes_since_signature
from aeris.signatures.verify import SignatureIntegrityError, verify_stored_signature

logger = logging.getLogger(__name__)

Renderer = Callable[[ReportData, ReportImages], bytes]
_MEASUREMENT_FIELDS = ("supply_air_temp_c", "return_air_temp_c", "air_speed_ms")
CONTENT_TYPE = "application/pdf"

MAX_CONCURRENT_REPORTS = 2  # por proceso
SLOT_WAIT_SECONDS = 5.0
_slots = threading.BoundedSemaphore(MAX_CONCURRENT_REPORTS)


def get_report_renderer() -> Renderer:
    """Dependencia de FastAPI; los tests la sustituyen con `dependency_overrides`."""
    return partial(render_pdf, assets_dir=None)


@dataclass(frozen=True)
class GeneratedReport:
    pdf: bytes
    sha256: str
    size_bytes: int


def _verified_signature(session: Session, work_order: WorkOrder) -> WoSignature:
    signature = session.scalars(
        select(WoSignature)
        .options(undefer(WoSignature.snapshot), undefer(WoSignature.signature_png))
        .where(WoSignature.work_order_id == work_order.id)
    ).one_or_none()
    if signature is None:
        raise ApiError(422, "signature_missing")
    try:
        verify_stored_signature(
            signature.snapshot,
            signature.snapshot_sha256,
            signature.signature_png,
            signature.png_sha256,
        )
    except SignatureIntegrityError as exc:
        # V0: solo un aviso en el log (sin auditoría aparte). Código estable, sin datos del parte.
        logger.warning(
            "Informe bloqueado: la firma guardada no es íntegra (OT %s)",
            work_order.id,
            extra={"event": "report.blocked", "reason": exc.code},
        )
        raise ApiError(409, "signature_integrity_error", {"integrity_code": exc.code}) from None
    return signature


def _name_of(session: Session, user_id: uuid.UUID | None) -> str:
    name = session.scalar(select(AppUser.name).where(AppUser.id == user_id))
    return name or ""


def _checklist_and_measurements(
    session: Session, work_order: WorkOrder
) -> tuple[tuple[ChecklistLine, ...], tuple[MeasurementLine, ...]]:
    try:
        checklist = get_checklist(session, work_order)
    except ApiError:  # 404 checklist_not_found: la OT no lleva checklist
        return (), ()
    lines = tuple(
        ChecklistLine(item.label.es, item.result, item.observation)
        for item in checklist.items
        if item.result is not None  # sin respuesta no hay nada que informar
    )
    measurements = []
    for field in _MEASUREMENT_FIELDS:
        raw = getattr(checklist, field)
        measurements.append(MeasurementLine(field, None if raw is None else Decimal(repr(raw))))
    return lines, tuple(measurements)


def _equipment(session: Session, work_order: WorkOrder) -> tuple[EquipmentData, ...]:
    rows = session.execute(
        select(
            Equipment.typology,
            Equipment.brand,
            Equipment.model,
            Equipment.serial_number,
            Equipment.location,
        )
        .join(WoEquipment, WoEquipment.equipment_id == Equipment.id)
        .where(WoEquipment.work_order_id == work_order.id)
        .order_by(WoEquipment.position)
    ).all()
    return tuple(EquipmentData(*row) for row in rows)


def _report_data(
    session: Session,
    work_order: WorkOrder,
    signature: WoSignature,
    photos: list[WoPhoto],
    approver_id: uuid.UUID,
    approved_at: datetime,
) -> ReportData:
    tenant = session.execute(
        select(Tenant.name, Tenant.tax_id).where(Tenant.id == work_order.tenant_id)
    ).one()
    installation = session.execute(
        select(
            Installation.name,
            Installation.address_line,
            Installation.postal_code,
            Installation.city,
            Customer.name,
            Customer.tax_id,
            Customer.contact_name,
        )
        .join(Customer, Customer.id == Installation.customer_id)
        .where(Installation.id == work_order.installation_id)
    ).one()
    checklist, measurements = _checklist_and_measurements(session, work_order)
    return ReportData(
        work_order_id=work_order.id,
        work_order_type=work_order.type,
        scheduled_date=work_order.scheduled_date,
        started_at=work_order.started_at,
        submitted_at=work_order.submitted_at,
        company=CompanyData(name=tenant.name, tax_id=tenant.tax_id),
        customer=CustomerData(
            name=installation[4], tax_id=installation[5], contact_name=installation[6]
        ),
        installation=InstallationData(*installation[:4]),
        equipment=_equipment(session, work_order),
        technician_name=_name_of(session, work_order.assigned_technician_id),
        checklist=checklist,
        measurements=measurements,
        photos=tuple(PhotoData(p.id, p.captured_at, p.sha256) for p in photos),
        signature=SignatureData(
            signer_name=signature.signer_name,
            signer_role=signature.signer_role,
            signed_at=signature.signed_at,
            snapshot_sha256=signature.snapshot_sha256,
        ),
        approver_name=_name_of(session, approver_id),
        approved_at=approved_at,
        changed_after_signature=has_changes_since_signature(session, work_order),
    )


def _images(storage: Storage, photos: list[WoPhoto], signature: WoSignature) -> ReportImages:
    recoded: dict[uuid.UUID, bytes | None] = {}
    for photo in photos:
        try:
            data = storage.get(photo.storage_key)
        except StorageError:
            raise ApiError(503, "storage_unavailable") from None
        recoded[photo.id] = recode_photo(data, expected_sha256=photo.sha256, image_id=photo.id)
    return ReportImages(
        photos=recoded,
        signature=recode_signature(signature.signature_png, image_id=signature.id),
    )


def generate_report(
    session: Session,
    storage: Storage,
    work_order: WorkOrder,
    *,
    approver_id: uuid.UUID,
    approved_at: datetime,
    renderer: Renderer | None = None,
    assets_dir: Path | None = None,
) -> GeneratedReport:
    """PDF del informe con su SHA-256. No hace commit ni sube nada."""
    signature = _verified_signature(session, work_order)
    photos = list(
        session.scalars(
            select(WoPhoto)
            .where(WoPhoto.work_order_id == work_order.id)
            .order_by(WoPhoto.captured_at, WoPhoto.id)
        )
    )
    data = _report_data(session, work_order, signature, photos, approver_id, approved_at)
    images = _images(storage, photos, signature)
    render = renderer or partial(render_pdf, assets_dir=assets_dir)
    try:
        pdf = render(data, images)
    except (Exception, FatalURLFetchingError) as exc:  # FatalURLFetchingError no es Exception
        # Solo la clase de la excepción: el texto puede citar datos del parte.
        logger.error(
            "Fallo al generar el informe (OT %s): %s",
            work_order.id,
            type(exc).__name__,
            extra={"event": "report.failed"},
        )
        raise ApiError(500, "report_generation_failed") from None
    return GeneratedReport(pdf=pdf, sha256=hashlib.sha256(pdf).hexdigest(), size_bytes=len(pdf))


# --- Informe definitivo (al aprobar) -------------------------------------------------------------


@dataclass(frozen=True)
class PendingReport:
    """Informe generado y con su fila en `wo_report`, pendiente de subir y confirmar."""

    storage_key: str
    pdf: bytes
    audit: dict[str, str | int]  # sin la clave del objeto


@contextmanager
def _slot() -> Iterator[None]:
    """Hueco de generación: limita la memoria de los renders simultáneos del proceso."""
    slots = _slots
    if not slots.acquire(timeout=SLOT_WAIT_SECONDS):
        logger.warning("Sin hueco para generar el informe", extra={"event": "report.busy"})
        raise ApiError(503, "report_busy")
    try:
        yield
    finally:
        slots.release()


def prepare_final_report(
    session: Session, storage: Storage, work_order: WorkOrder, renderer: Renderer
) -> PendingReport:
    """Genera el PDF de una OT recién aprobada e inserta su fila. Sin subir ni hacer commit.

    La OT llega bloqueada y con `approved_by` y `closed_at` puestos por la transición.
    """
    approver_id, approved_at = work_order.approved_by, work_order.closed_at
    if approver_id is None or approved_at is None:
        raise RuntimeError("La OT no está aprobada")
    with _slot():
        report = generate_report(
            session,
            storage,
            work_order,
            approver_id=approver_id,
            approved_at=approved_at,
            renderer=renderer,
        )
    row = WoReport(
        id=uuid.uuid4(),
        tenant_id=work_order.tenant_id,
        work_order_id=work_order.id,
        kind="final",
        storage_key=f"{work_order.tenant_id}/reports/{uuid.uuid4()}.pdf",
        sha256=report.sha256,
        size_bytes=report.size_bytes,
        generated_at=approved_at,
        generated_by=approver_id,
    )
    session.add(row)
    session.flush()
    return PendingReport(
        storage_key=row.storage_key,
        pdf=report.pdf,
        audit={"id": str(row.id), "sha256": report.sha256, "size_bytes": report.size_bytes},
    )


def publish_report(session: Session, storage: Storage, report: PendingReport) -> None:
    """Sube el PDF y confirma la aprobación. Si el commit falla, borra el objeto."""
    try:
        storage.put(report.storage_key, report.pdf, CONTENT_TYPE)
    except StorageError:
        raise ApiError(503, "storage_unavailable") from None
    try:
        session.commit()
    except Exception:
        discard_object(storage, report.storage_key)
        raise


# --- Descarga ------------------------------------------------------------------------------------


@dataclass(frozen=True)
class StoredReport:
    pdf: bytes
    report_id: uuid.UUID
    sha256: str


def read_report(session: Session, storage: Storage, work_order: WorkOrder) -> StoredReport:
    """PDF guardado de una OT finalizada, comprobado contra su SHA-256."""
    row = None
    if work_order.status == "completed":
        row = session.execute(
            select(WoReport.id, WoReport.storage_key, WoReport.sha256).where(
                WoReport.work_order_id == work_order.id, WoReport.kind == "final"
            )
        ).one_or_none()
    if row is None:
        raise ApiError(404, "report_not_found")
    try:
        pdf = storage.get(row.storage_key)
    except StorageError:
        raise ApiError(503, "storage_unavailable") from None
    if hashlib.sha256(pdf).hexdigest() != row.sha256:
        logger.error(
            "El informe guardado no coincide con su SHA-256 (OT %s)",
            work_order.id,
            extra={"event": "report.integrity_failed"},
        )
        raise ApiError(500, "report_integrity_error")
    return StoredReport(pdf=pdf, report_id=row.id, sha256=row.sha256)
