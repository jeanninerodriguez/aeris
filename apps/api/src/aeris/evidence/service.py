"""Fotos de una OT: reglas de subida, listado, contenido y borrado.

Orden de comprobaciones del POST (401/403 de rol y 422 de forma del formulario salen antes, de las
dependencias de FastAPI; el 413 de un cuerpo enorme, antes aún, del middleware): 404 OT (con
FOR UPDATE) -> 403 no es el técnico asignado -> 409 work_order_not_editable -> 409 photos_locked
-> 413 photo_too_large -> 422 photo_hash_mismatch -> 422 invalid_photo_image -> foto repetida
(200 con la existente) -> 409 photo_limit_reached -> insertar fila, subir objeto, auditar y commit.

El bloqueo va antes que la respuesta idempotente: con la OT firmada y sin el bloque `photos`
abierto, ni una foto nueva ni una repetida se aceptan.

Hash: el cliente envía el SHA-256 de los bytes que manda y el servidor lo recalcula. Lo que se
guarda (y entra en la instantánea de la firma) es el hash de los bytes ya limpios de EXIF; la foto
repetida se detecta con ese hash, así que la misma foto con y sin EXIF es la misma.

Coherencia con el almacenamiento (la BD y S3 no comparten transacción):
- subida: fila y auditoría se insertan primero, luego el objeto y por último el commit. Si el
  objeto falla, rollback y 503. Si falla el commit, se intenta borrar el objeto y, si tampoco se
  puede, queda un aviso `Objeto huérfano` con la clave en el log.
- borrado: se borra la fila (con su auditoría) y se confirma; después se borra el objeto. Si el
  objeto no se puede borrar, queda el aviso de huérfano y la respuesta es 204 igualmente.
"""

import hashlib
import hmac
import logging
import uuid
from datetime import UTC, datetime

from sqlalchemy import delete, exists, func, select
from sqlalchemy.orm import Session

from aeris.audit.log import record_audit
from aeris.auth.deps import CurrentUser
from aeris.checklists.service import can_write
from aeris.errors import ApiError
from aeris.evidence.image import PhotoImageError, sanitize_jpeg
from aeris.evidence.schemas import PhotoOut
from aeris.evidence.storage import Storage, StorageError
from aeris.models import WoPhoto, WorkOrder, WoSignature
from aeris.signatures.snapshot import PhotoInput

logger = logging.getLogger("aeris.evidence")

MAX_PHOTOS = 10
MIN_PHOTOS = 3
CONTENT_TYPE = "image/jpeg"


def storage_key(tenant_id: uuid.UUID, work_order_id: uuid.UUID, photo_id: uuid.UUID) -> str:
    return f"{tenant_id}/work-orders/{work_order_id}/photos/{photo_id}.jpg"


def _out(row: WoPhoto) -> PhotoOut:
    return PhotoOut(
        id=row.id,
        captured_at=row.captured_at,
        captured_at_source=row.captured_at_source,  # type: ignore[arg-type]
        uploaded_at=row.created_at,
        sha256=row.sha256,
        size_bytes=row.size_bytes,
        width=row.width,
        height=row.height,
    )


def _audit_delta(out: PhotoOut) -> dict[str, object]:
    """Solo ids, hash, tamaño y hora de captura: nunca la clave del objeto ni datos personales."""
    dumped = out.model_dump(mode="json")
    return {
        "photo_id": dumped["id"],
        "sha256": dumped["sha256"],
        "size_bytes": dumped["size_bytes"],
        "captured_at": dumped["captured_at"],
        "captured_at_source": dumped["captured_at_source"],
    }


def count_photos(session: Session, work_order: WorkOrder) -> int:
    return int(
        session.scalar(
            select(func.count()).select_from(WoPhoto).where(WoPhoto.work_order_id == work_order.id)
        )
        or 0
    )


def photos_for_snapshot(session: Session, work_order: WorkOrder) -> tuple[PhotoInput, ...]:
    rows = session.execute(
        select(WoPhoto.id, WoPhoto.sha256, WoPhoto.captured_at)
        .where(WoPhoto.work_order_id == work_order.id)
        .order_by(WoPhoto.id)
    )
    return tuple(PhotoInput(r.id, r.sha256, r.captured_at) for r in rows)


def photos_locked(session: Session, work_order: WorkOrder) -> bool:
    """Firmada y sin el bloque `photos` abierto por una subsanación."""
    # Consulta local sobre la firma: importar signatures.service crearía un ciclo.
    signed = bool(
        session.scalar(select(exists().where(WoSignature.work_order_id == work_order.id)))
    )
    return signed and "photos" not in (work_order.unlocked_blocks or [])


def require_photo_editor(session: Session, user: CurrentUser, work_order: WorkOrder) -> None:
    """403 -> 409 estado -> 409 bloqueo, comunes a subir y borrar."""
    if not can_write(user, work_order):
        raise ApiError(403, "forbidden")
    if work_order.status != "in_progress":
        raise ApiError(409, "work_order_not_editable")
    if photos_locked(session, work_order):
        raise ApiError(409, "photos_locked")


def list_photos(session: Session, work_order: WorkOrder) -> list[PhotoOut]:
    rows = session.scalars(
        select(WoPhoto)
        .where(WoPhoto.work_order_id == work_order.id)
        .order_by(WoPhoto.captured_at, WoPhoto.id)
    )
    return [_out(r) for r in rows]


def _get_photo(session: Session, work_order: WorkOrder, photo_id: uuid.UUID) -> WoPhoto:
    row = session.scalars(
        select(WoPhoto).where(WoPhoto.id == photo_id, WoPhoto.work_order_id == work_order.id)
    ).one_or_none()
    if row is None:
        raise ApiError(404, "photo_not_found")
    return row


def read_photo(
    session: Session, storage: Storage, work_order: WorkOrder, photo_id: uuid.UUID
) -> bytes:
    row = _get_photo(session, work_order, photo_id)
    try:
        return storage.get(row.storage_key)
    except StorageError:
        raise ApiError(503, "storage_unavailable") from None


def _discard_object(storage: Storage, key: str) -> None:
    try:
        storage.delete(key)
    except StorageError:
        logger.warning("Objeto huérfano en el almacenamiento", extra={"storage_key": key})


def add_photo(
    session: Session,
    storage: Storage,
    user: CurrentUser,
    work_order: WorkOrder,
    data: bytes,
    client_sha256: str,
    captured_at: datetime | None,
) -> tuple[PhotoOut, bool]:
    """Valida, guarda y confirma la foto. Devuelve (foto, creada); creada=False es un reintento.

    Hace el commit (fila, auditoría y objeto van juntos). La OT llega bloqueada (FOR UPDATE).
    """
    if not hmac.compare_digest(hashlib.sha256(data).hexdigest(), client_sha256):
        raise ApiError(422, "photo_hash_mismatch")
    try:
        clean = sanitize_jpeg(data)
    except PhotoImageError as exc:
        raise ApiError(422, exc.code) from None
    digest = hashlib.sha256(clean.data).hexdigest()

    existing = session.scalars(
        select(WoPhoto).where(WoPhoto.work_order_id == work_order.id, WoPhoto.sha256 == digest)
    ).one_or_none()
    if existing is not None:
        return _out(existing), False
    if count_photos(session, work_order) >= MAX_PHOTOS:
        raise ApiError(409, "photo_limit_reached")

    now = datetime.now(UTC)
    trusted = captured_at is not None and captured_at <= now
    photo_id = uuid.uuid4()
    key = storage_key(user.tenant_id, work_order.id, photo_id)
    row = WoPhoto(
        id=photo_id,
        tenant_id=user.tenant_id,
        work_order_id=work_order.id,
        storage_key=key,
        sha256=digest,
        size_bytes=len(clean.data),
        width=clean.width,
        height=clean.height,
        content_type=CONTENT_TYPE,
        captured_at=captured_at if trusted and captured_at is not None else now,
        captured_at_source="device" if trusted else "upload",
        uploaded_by=user.user_id,
        created_at=now,
        updated_at=now,
    )
    session.add(row)
    session.flush()
    out = _out(row)
    record_audit(
        session,
        tenant_id=user.tenant_id,
        user_id=user.user_id,
        entity="work_order",
        entity_id=work_order.id,
        action_type="photo.upload",
        delta=_audit_delta(out),
    )
    try:
        storage.put(key, clean.data, CONTENT_TYPE)
    except StorageError:
        raise ApiError(503, "storage_unavailable") from None
    try:
        session.commit()
    except Exception:
        _discard_object(storage, key)
        raise
    return out, True


def remove_photo(
    session: Session,
    storage: Storage,
    user: CurrentUser,
    work_order: WorkOrder,
    photo_id: uuid.UUID,
) -> None:
    """Borra la foto (fila + auditoría, commit) y después el objeto. Sin 409 si el objeto falla."""
    row = _get_photo(session, work_order, photo_id)
    out = _out(row)
    key = row.storage_key
    record_audit(
        session,
        tenant_id=user.tenant_id,
        user_id=user.user_id,
        entity="work_order",
        entity_id=work_order.id,
        action_type="photo.delete",
        delta=_audit_delta(out),
    )
    session.execute(delete(WoPhoto).where(WoPhoto.id == photo_id))
    session.commit()
    _discard_object(storage, key)
