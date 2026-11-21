"""/work-orders/{id}/checklist: leer y guardar el checklist de la OT.

El tenant y el usuario salen de la sesión. Lectura: admin y gerente, cualquier OT de su empresa;
el técnico, solo las suyas y en cualquier estado. Escritura: solo el técnico asignado, con la OT en
ejecución. El guardado y su auditoría van en la misma transacción.
"""

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends

from aeris.audit.log import record_audit
from aeris.auth.deps import CurrentUser, require_roles
from aeris.checklists import service
from aeris.checklists.schemas import ChecklistOut, ChecklistSave
from aeris.errors import ErrorResponse
from aeris.tenancy import TenantSession
from aeris.work_orders.service import load_work_order

router = APIRouter(
    prefix="/work-orders/{work_order_id}/checklist",
    tags=["checklists"],
    responses={
        401: {"model": ErrorResponse, "description": "unauthorized"},
        403: {"model": ErrorResponse, "description": "forbidden o csrf_failed"},
    },
)

AnyUser = Annotated[CurrentUser, Depends(require_roles("admin", "manager", "technician"))]

NOT_FOUND: dict[int | str, dict[str, Any]] = {
    404: {
        "model": ErrorResponse,
        "description": "work_order_not_found o checklist_not_found",
    }
}


@router.get(
    "",
    response_model=ChecklistOut,
    summary="Ver el checklist de la OT (esqueleto vacío si aún no se ha guardado nada)",
    responses=NOT_FOUND,
)
def get_checklist(work_order_id: uuid.UUID, session: TenantSession, user: AnyUser) -> ChecklistOut:
    return service.get_checklist(session, load_work_order(session, user, work_order_id))


@router.put(
    "",
    response_model=ChecklistOut,
    summary="Guardar respuestas y mediciones (parcial e idempotente; solo el técnico asignado)",
    responses={
        **NOT_FOUND,
        409: {
            "model": ErrorResponse,
            "description": (
                "work_order_not_editable o checklist_locked (OT firmada: solo se puede cambiar "
                "lo que abrió la subsanación)"
            ),
        },
        422: {
            "model": ErrorResponse,
            "description": "validation_error, invalid_item_code o na_not_allowed",
        },
    },
)
def save_checklist(
    work_order_id: uuid.UUID, body: ChecklistSave, session: TenantSession, user: AnyUser
) -> ChecklistOut:
    work_order = load_work_order(session, user, work_order_id, lock=True)
    out, delta = service.save_checklist(session, user, work_order, body)
    if delta is not None:
        record_audit(
            session,
            tenant_id=user.tenant_id,
            user_id=user.user_id,
            entity="work_order",
            entity_id=work_order.id,
            action_type="checklist.save",
            delta=delta,
        )
        session.commit()  # cambios y auditoría, juntos
    return out
