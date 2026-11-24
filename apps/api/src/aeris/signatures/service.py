"""Firma de una OT: comprobaciones, instantánea sellada e inserción (solo inserción en la BD).

Orden de comprobaciones del POST (401/403 de rol y 422 de forma del cuerpo salen antes, de las
dependencias de FastAPI): 404 OT (con FOR UPDATE) -> 403 no es el técnico asignado -> 409
already_signed -> 409 work_order_not_editable -> 422 invalid_signature_image -> 422
checklist_incomplete -> 422 photos_missing (menos de 3 fotos). `already_signed` va antes que el
estado: una OT firmada que ya está en aprobación se explica por la firma, no por el estado.

Los dos hashes y `signed_at` los fija el servidor sobre los mismos bytes que se guardan; nada de
esto viene del cliente. Los datos personales (nombre, cargo) y la imagen no salen de aquí hacia
logs ni auditoría.
"""

import uuid
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import exists, insert, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from aeris.auth.deps import CurrentUser
from aeris.checklists.service import (
    MEASUREMENTS,
    _answers,
    _checklist_row,
    _template_of,
    can_write,
)
from aeris.checklists.templates import TemplateNotFoundError, template_for_work_order
from aeris.errors import ApiError
from aeris.evidence.service import photos_for_snapshot
from aeris.models import WoEquipment, WorkOrder, WoSignature
from aeris.signatures.image import decode_signature_image
from aeris.signatures.schemas import SignatureCreate, SignatureOut
from aeris.signatures.snapshot import (
    SNAPSHOT_VERSION,
    AnswerInput,
    SignatureImageError,
    SnapshotInput,
    build_snapshot,
    canonical_json,
    png_sha256,
    snapshot_sha256,
)
from aeris.work_orders.completeness import require_checklist_and_photos

UNIQUE_VIOLATION = "23505"


def has_signature(session: Session, work_order: WorkOrder) -> bool:
    """¿Tiene la OT firma? EXISTS sobre el id: no carga las columnas pesadas."""
    return bool(session.scalar(select(exists().where(WoSignature.work_order_id == work_order.id))))


def get_signature(session: Session, work_order: WorkOrder) -> SignatureOut:
    row = session.execute(
        select(
            WoSignature.signed_at,
            WoSignature.signer_name,
            WoSignature.signer_role,
            WoSignature.snapshot_sha256,
        ).where(WoSignature.work_order_id == work_order.id)
    ).one_or_none()
    if row is None:
        raise ApiError(404, "signature_not_found")
    return SignatureOut(
        signed_at=row.signed_at,
        signer_name=row.signer_name,
        signer_role=row.signer_role,
        snapshot_sha256=row.snapshot_sha256,
    )


def _snapshot_input(
    session: Session,
    technician_id: uuid.UUID,
    work_order: WorkOrder,
    signer_name: str,
    signer_role: str,
    png_hash: str,
    signed_at: datetime,
) -> SnapshotInput:
    equipment_ids = tuple(
        session.scalars(
            select(WoEquipment.equipment_id)
            .where(WoEquipment.work_order_id == work_order.id)
            .order_by(WoEquipment.position)
        )
    )
    template_code: str | None = None
    template_version: int | None = None
    answers: tuple[AnswerInput, ...] = ()
    measurements: dict[str, Decimal | None] = {}
    try:
        current = template_for_work_order(session, work_order)
    except TemplateNotFoundError:
        pass  # OT sin plantilla: template null, sin respuestas ni mediciones
    else:
        row = _checklist_row(session, work_order)
        template = _template_of(row, current)
        template_code, template_version = template.code, template.version
        answers = tuple(
            AnswerInput(a.item_code, a.result, a.observation)
            for a in _answers(session, work_order).values()
        )
        measurements = {
            name: (getattr(row, name) if row is not None else None) for name in MEASUREMENTS
        }
    return SnapshotInput(
        work_order_id=work_order.id,
        work_order_type=work_order.type,
        equipment_ids=equipment_ids,
        template_code=template_code,
        template_version=template_version,
        answers=answers,
        measurements=measurements,
        signer_name=signer_name,
        signer_role=signer_role,
        technician_id=technician_id,
        signed_at=signed_at,
        png_sha256=png_hash,
        photos=photos_for_snapshot(session, work_order),
    )


def _snapshot_text(
    session: Session,
    technician_id: uuid.UUID,
    work_order: WorkOrder,
    signer_name: str,
    signer_role: str,
    png_hash: str,
    signed_at: datetime,
) -> str:
    """Texto canónico de la instantánea con los datos ACTUALES de la OT.

    Es la única ruta que construye la instantánea: la usan la firma (al sellar) y la comparación
    posterior (`has_changes_since_signature`). Así no hay dos lógicas que puedan divergir.
    """
    snapshot = build_snapshot(
        _snapshot_input(
            session, technician_id, work_order, signer_name, signer_role, png_hash, signed_at
        )
    )
    return canonical_json(snapshot).decode("utf-8")


def has_changes_since_signature(session: Session, work_order: WorkOrder) -> bool:
    """¿Los datos actuales de la OT ya no coinciden con la instantánea firmada?

    Reconstruye la instantánea con los mismos datos de firma (firmante, cargo, hora, técnico y hash
    del trazo) y los datos de campo de ahora, y la compara con el texto guardado. Ocurre tras una
    subsanación (cambios de checklist, mediciones o fotos sin firma nueva). Sin firma, False.
    """
    row = session.execute(
        select(
            WoSignature.signer_name,
            WoSignature.signer_role,
            WoSignature.signed_at,
            WoSignature.signed_by_user_id,
            WoSignature.png_sha256,
            WoSignature.snapshot,
        ).where(WoSignature.work_order_id == work_order.id)
    ).one_or_none()
    if row is None:
        return False
    current = _snapshot_text(
        session,
        row.signed_by_user_id,
        work_order,
        row.signer_name,
        row.signer_role,
        row.png_sha256,
        row.signed_at,
    )
    return bool(current != row.snapshot)


def create_signature(
    session: Session, user: CurrentUser, work_order: WorkOrder, body: SignatureCreate
) -> SignatureOut:
    """Valida, sella e inserta la firma. Sin commit; la OT llega bloqueada (FOR UPDATE)."""
    if not can_write(user, work_order):
        raise ApiError(403, "forbidden")
    if has_signature(session, work_order):
        raise ApiError(409, "already_signed")
    if work_order.status != "in_progress":
        raise ApiError(409, "work_order_not_editable")
    try:
        png = decode_signature_image(body.signature_png)
    except SignatureImageError as exc:
        raise ApiError(422, exc.code) from None
    require_checklist_and_photos(session, work_order)

    signed_at = datetime.now(UTC)
    png_hash = png_sha256(png)
    snapshot_text = _snapshot_text(
        session, user.user_id, work_order, body.signer_name, body.signer_role, png_hash, signed_at
    )
    snapshot_hash = snapshot_sha256(snapshot_text.encode("utf-8"))
    try:
        # SAVEPOINT: un choque con el UNIQUE no estropea la transacción de quien llama.
        with session.begin_nested():
            session.execute(
                insert(WoSignature).values(
                    tenant_id=user.tenant_id,
                    work_order_id=work_order.id,
                    signer_name=body.signer_name,
                    signer_role=body.signer_role,
                    signed_at=signed_at,
                    signed_by_user_id=user.user_id,
                    signature_png=png,
                    png_sha256=png_hash,
                    snapshot=snapshot_text,
                    snapshot_sha256=snapshot_hash,
                    snapshot_version=SNAPSHOT_VERSION,
                )
            )
    except IntegrityError as exc:
        if getattr(exc.orig, "sqlstate", None) == UNIQUE_VIOLATION:
            raise ApiError(409, "already_signed") from None
        raise
    return SignatureOut(
        signed_at=signed_at,
        signer_name=body.signer_name,
        signer_role=body.signer_role,
        snapshot_sha256=snapshot_hash,
    )


def signature_audit_delta(out: SignatureOut) -> dict[str, str]:
    """Delta de auditoría: solo fecha y hash. Nunca nombre, cargo, imagen ni instantánea."""
    return {
        "signed_at": out.signed_at.astimezone(UTC).isoformat(),
        "snapshot_sha256": out.snapshot_sha256,
    }


__all__ = [
    "create_signature",
    "get_signature",
    "has_changes_since_signature",
    "has_signature",
    "signature_audit_delta",
]
