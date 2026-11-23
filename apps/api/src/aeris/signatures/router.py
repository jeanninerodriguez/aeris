"""/work-orders/{id}/signature: firmar la OT y consultar el resumen de la firma.

El tenant y el usuario salen de la sesión. POST: solo el técnico asignado, con la OT en ejecución;
la firma y su auditoría van en la misma transacción. GET: admin y gerente, cualquier OT de su
empresa; el técnico, solo las suyas. Las respuestas nunca llevan la imagen ni la instantánea.
"""

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends

from aeris.audit.log import record_audit
from aeris.auth.deps import CurrentUser, require_roles
from aeris.errors import ChecklistIncompleteResponse, ErrorResponse
from aeris.signatures import service
from aeris.signatures.schemas import SignatureCreate, SignatureOut
from aeris.tenancy import TenantSession
from aeris.work_orders.service import load_work_order

router = APIRouter(
    prefix="/work-orders/{work_order_id}/signature",
    tags=["signatures"],
    responses={
        401: {"model": ErrorResponse, "description": "unauthorized"},
        403: {"model": ErrorResponse, "description": "forbidden o csrf_failed"},
    },
)

AnyUser = Annotated[CurrentUser, Depends(require_roles("admin", "manager", "technician"))]
TechnicianUser = Annotated[CurrentUser, Depends(require_roles("technician"))]

SIGN_RESPONSES: dict[int | str, dict[str, Any]] = {
    404: {"model": ErrorResponse, "description": "work_order_not_found"},
    409: {
        "model": ErrorResponse,
        "description": "already_signed o work_order_not_editable",
    },
    422: {
        "model": ChecklistIncompleteResponse,
        "description": (
            "checklist_incomplete (ítems o mediciones sin rellenar), photos_missing (menos de 3 "
            "fotos; con photos_count y photos_required), invalid_signature_image "
            "o validation_error (nombre, cargo o cuerpo no válidos)"
        ),
    },
}


@router.post(
    "",
    status_code=201,
    response_model=SignatureOut,
    summary="Firmar la OT en nombre del cliente (solo el técnico asignado, OT en ejecución)",
    responses=SIGN_RESPONSES,
)
def sign_work_order(
    work_order_id: uuid.UUID, body: SignatureCreate, session: TenantSession, user: TechnicianUser
) -> SignatureOut:
    work_order = load_work_order(session, user, work_order_id, lock=True)
    out = service.create_signature(session, user, work_order, body)
    record_audit(
        session,
        tenant_id=user.tenant_id,
        user_id=user.user_id,
        entity="work_order",
        entity_id=work_order.id,
        action_type="signature.create",
        delta=service.signature_audit_delta(out),
    )
    session.commit()  # firma y auditoría, juntas
    return out


@router.get(
    "",
    response_model=SignatureOut,
    summary="Ver el resumen de la firma de la OT (sin imagen ni instantánea)",
    responses={
        404: {"model": ErrorResponse, "description": "work_order_not_found o signature_not_found"}
    },
)
def get_signature(work_order_id: uuid.UUID, session: TenantSession, user: AnyUser) -> SignatureOut:
    return service.get_signature(session, load_work_order(session, user, work_order_id))
