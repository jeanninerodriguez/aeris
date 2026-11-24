"""/work-orders/{id}/photos: subir, listar, servir y borrar las fotos de una OT.

Todo pasa por la API (multipart; el navegador nunca habla con el almacenamiento). El tenant y el
usuario salen de la sesión. Subir y borrar: solo el técnico asignado, OT en ejecución y fotos no
bloqueadas por la firma. Listar y ver: admin y gerente (cualquier OT de su empresa) y el técnico
(solo las suyas). Las reglas están en `evidence.service`.
"""

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, File, Form, Response, UploadFile
from pydantic import AwareDatetime

from aeris.auth.deps import CurrentUser, require_roles
from aeris.errors import ApiError, ErrorResponse
from aeris.evidence import service
from aeris.evidence.image import MAX_PHOTO_BYTES
from aeris.evidence.schemas import PhotoOut
from aeris.evidence.storage import Storage, get_storage
from aeris.tenancy import TenantSession
from aeris.work_orders.service import load_work_order

router = APIRouter(
    prefix="/work-orders/{work_order_id}/photos",
    tags=["photos"],
    responses={
        401: {"model": ErrorResponse, "description": "unauthorized"},
        403: {"model": ErrorResponse, "description": "forbidden o csrf_failed"},
    },
)

AnyUser = Annotated[CurrentUser, Depends(require_roles("admin", "manager", "technician"))]
TechnicianUser = Annotated[CurrentUser, Depends(require_roles("technician"))]
StorageDep = Annotated[Storage, Depends(get_storage)]

WRITE_RESPONSES: dict[int | str, dict[str, Any]] = {
    404: {"model": ErrorResponse, "description": "work_order_not_found o photo_not_found"},
    409: {
        "model": ErrorResponse,
        "description": "work_order_not_editable, photos_locked o photo_limit_reached",
    },
    503: {"model": ErrorResponse, "description": "storage_unavailable"},
}


@router.post(
    "",
    status_code=201,
    response_model=PhotoOut,
    summary="Subir una foto (solo el técnico asignado, OT en ejecución, fotos no bloqueadas)",
    description=(
        "Multipart con `file` (JPEG, hasta 512 KB), `sha256` (de los bytes enviados) y "
        "`captured_at` (opcional, con zona horaria). 201 con la foto nueva; 200 con la existente "
        "si ya estaba subida (mismo contenido en la misma OT): no cuenta para el tope de 10."
    ),
    responses={
        **WRITE_RESPONSES,
        200: {"model": PhotoOut, "description": "La foto ya estaba subida (reintento idempotente)"},
        413: {"model": ErrorResponse, "description": "photo_too_large"},
        422: {
            "model": ErrorResponse,
            "description": (
                "photo_hash_mismatch, invalid_photo_image o validation_error (formulario)"
            ),
        },
    },
)
def upload_photo(
    work_order_id: uuid.UUID,
    response: Response,
    session: TenantSession,
    storage: StorageDep,
    user: TechnicianUser,
    file: Annotated[UploadFile, File(description="JPEG de la foto")],
    sha256: Annotated[str, Form(pattern=r"^[0-9a-f]{64}$")],
    captured_at: Annotated[AwareDatetime | None, Form()] = None,
) -> PhotoOut:
    work_order = load_work_order(session, user, work_order_id, lock=True)
    service.require_photo_editor(session, user, work_order)
    data = file.file.read(MAX_PHOTO_BYTES + 1)
    if len(data) > MAX_PHOTO_BYTES:
        raise ApiError(413, "photo_too_large")
    photo, created = service.add_photo(
        session, storage, user, work_order, data, sha256, captured_at
    )
    if not created:
        response.status_code = 200
    return photo


@router.get(
    "",
    response_model=list[PhotoOut],
    summary="Listar las fotos de la OT por hora de captura",
    responses={404: {"model": ErrorResponse, "description": "work_order_not_found"}},
)
def list_photos(work_order_id: uuid.UUID, session: TenantSession, user: AnyUser) -> list[PhotoOut]:
    return service.list_photos(session, load_work_order(session, user, work_order_id))


@router.get(
    "/{photo_id}/content",
    summary="Ver la foto (JPEG sin EXIF)",
    response_class=Response,
    responses={
        200: {"content": {"image/jpeg": {}}, "description": "Bytes del JPEG guardado"},
        404: {"model": ErrorResponse, "description": "work_order_not_found o photo_not_found"},
        503: {"model": ErrorResponse, "description": "storage_unavailable"},
    },
)
def photo_content(
    work_order_id: uuid.UUID,
    photo_id: uuid.UUID,
    session: TenantSession,
    storage: StorageDep,
    user: AnyUser,
) -> Response:
    work_order = load_work_order(session, user, work_order_id)
    data = service.read_photo(session, storage, work_order, photo_id)
    return Response(
        content=data,
        media_type=service.CONTENT_TYPE,
        headers={
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
            "Content-Security-Policy": "default-src 'none'",
            "Content-Disposition": "inline",
        },
    )


@router.delete(
    "/{photo_id}",
    status_code=204,
    summary="Borrar una foto (antes de firmar o con el bloque de fotos abierto)",
    responses=WRITE_RESPONSES,
)
def delete_photo(
    work_order_id: uuid.UUID,
    photo_id: uuid.UUID,
    session: TenantSession,
    storage: StorageDep,
    user: TechnicianUser,
) -> Response:
    work_order = load_work_order(session, user, work_order_id, lock=True)
    service.require_photo_editor(session, user, work_order)
    service.remove_photo(session, storage, user, work_order, photo_id)
    return Response(status_code=204)
