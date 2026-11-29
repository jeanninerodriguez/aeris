"""/work-orders: crear, listar, ver y transiciones por acción. Nunca PATCH de estado.

El tenant y el usuario salen siempre de la sesión. Cada transición bloquea la fila de la OT
(SELECT ... FOR UPDATE), cambia el estado y escribe su fila de auditoría en la misma transacción.
Una acción por ruta (`/transitions/assign`, ...) para que el OpenAPI tipe el cuerpo de cada una;
una acción desconocida es un 404.
"""

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query

from aeris.audit.log import record_audit
from aeris.auth.deps import Clock, CurrentUser, get_clock, require_roles
from aeris.errors import ChecklistIncompleteResponse, ErrorResponse
from aeris.evidence.storage import Storage, get_storage
from aeris.pagination import Pagination
from aeris.reports import service as reports
from aeris.tenancy import TenantSession
from aeris.validation import CustomerSearch, FilterUUID
from aeris.work_orders import service
from aeris.work_orders.schemas import (
    AssignBody,
    RequestFixBody,
    WorkOrderCreate,
    WorkOrderDetail,
    WorkOrderPage,
    WorkOrderStatus,
)
from aeris.work_orders.state_machine import TRANSITIONS, apply_transition

router = APIRouter(
    prefix="/work-orders",
    tags=["work_orders"],
    responses={
        401: {"model": ErrorResponse, "description": "unauthorized"},
        403: {"model": ErrorResponse, "description": "forbidden o csrf_failed"},
    },
)

ANY_ROLE = ("admin", "manager", "technician")
AnyUser = Annotated[CurrentUser, Depends(require_roles(*ANY_ROLE))]
ManagerUser = Annotated[CurrentUser, Depends(require_roles("admin", "manager"))]
TechnicianUser = Annotated[CurrentUser, Depends(require_roles("technician"))]

NOT_FOUND: dict[int | str, dict[str, Any]] = {
    404: {"model": ErrorResponse, "description": "work_order_not_found"}
}
TRANSITION_RESPONSES: dict[int | str, dict[str, Any]] = {
    **NOT_FOUND,
    409: {"model": ErrorResponse, "description": "invalid_transition"},
}


@router.post(
    "",
    status_code=201,
    response_model=WorkOrderDetail,
    summary="Crear una orden de trabajo (T1, nace pendiente)",
    responses={
        404: {
            "model": ErrorResponse,
            "description": "installation_not_found o equipment_not_found",
        },
        422: {"model": ErrorResponse, "description": "validation_error"},
    },
)
def create_work_order(
    body: WorkOrderCreate, session: TenantSession, user: ManagerUser
) -> WorkOrderDetail:
    work_order = service.create_work_order(session, user, body)
    record_audit(
        session,
        tenant_id=user.tenant_id,
        user_id=user.user_id,
        entity="work_order",
        entity_id=work_order.id,
        action_type="create",
        delta={
            "to_status": work_order.status,
            "installation_id": str(work_order.installation_id),
            "type": work_order.type,
            "equipment_count": len(body.equipment_ids),
        },
    )
    out = service.build_detail(session, work_order)
    session.commit()
    return out


@router.get("", response_model=WorkOrderPage, summary="Listar órdenes de trabajo")
def list_work_orders(
    session: TenantSession,
    page: Pagination,
    user: AnyUser,
    status: Annotated[WorkOrderStatus | None, Query(description="Solo este estado")] = None,
    number: Annotated[
        str | None,
        Query(
            pattern=r"^[0-9a-fA-F]{1,8}$",
            description=(
                "Principio del número de OT (los 8 primeros caracteres del id): de 1 a 8 "
                "caracteres hexadecimales, sin distinguir mayúsculas"
            ),
        ),
    ] = None,
    customer: Annotated[
        CustomerSearch | None,
        Query(
            description=(
                "Texto contenido en el nombre del cliente, sin distinguir mayúsculas (las tildes "
                "sí se distinguen). De 2 a 100 caracteres tras recortar los espacios; %, _ y \\ "
                "se buscan como texto"
            ),
        ),
    ] = None,
    technician_id: Annotated[
        FilterUUID | None,
        Query(
            description=(
                "Solo las asignadas a este técnico. Si no existe en la empresa, la lista sale vacía"
            ),
        ),
    ] = None,
) -> WorkOrderPage:
    """Admin y gerente ven las de la empresa; el técnico, solo las suyas. Más recientes primero.

    Los filtros son opcionales y se combinan con AND; `total` cuenta las OT que los cumplen.
    """
    return service.list_work_orders(
        session,
        user,
        status=status,
        number=number,
        customer=customer,
        technician_id=technician_id,
        limit=page.limit,
        offset=page.offset,
    )


@router.get(
    "/{work_order_id}",
    response_model=WorkOrderDetail,
    summary="Ver una orden de trabajo con cliente, instalación y equipos reducidos",
    responses=NOT_FOUND,
)
def get_work_order(
    work_order_id: uuid.UUID, session: TenantSession, user: AnyUser
) -> WorkOrderDetail:
    return service.build_detail(session, service.load_work_order(session, user, work_order_id))


def _run(
    action: str,
    work_order_id: uuid.UUID,
    session: TenantSession,
    user: CurrentUser,
    clock: Clock,
    params: dict[str, Any],
    report: tuple[Storage, reports.Renderer] | None = None,
) -> WorkOrderDetail:
    """Aplica la acción y su auditoría en una transacción. Con `report` (approve), además genera
    y guarda el informe dentro de ella: si algo falla, la OT no cambia."""
    work_order = service.load_work_order(session, user, work_order_id, lock=True)
    delta = apply_transition(session, work_order, TRANSITIONS[action], user, params, clock())
    pending = None
    if report is not None:
        pending = reports.prepare_final_report(session, report[0], work_order, report[1])
        delta["report"] = pending.audit
    record_audit(
        session,
        tenant_id=user.tenant_id,
        user_id=user.user_id,
        entity="work_order",
        entity_id=work_order.id,
        action_type=f"transition.{action}",
        delta=delta,
    )
    out = service.build_detail(session, work_order)
    if report is None or pending is None:
        session.commit()  # transición y auditoría, juntas
    else:
        reports.publish_report(session, report[0], pending)  # sube el PDF y hace el commit
    return out


@router.post(
    "/{work_order_id}/transitions/assign",
    response_model=WorkOrderDetail,
    summary="Asignar técnico y fecha (T3, y T4 si ya estaba asignada)",
    responses={
        **TRANSITION_RESPONSES,
        404: {
            "model": ErrorResponse,
            "description": "work_order_not_found o technician_not_found",
        },
        422: {"model": ErrorResponse, "description": "validation_error o invalid_technician"},
    },
)
def assign(
    work_order_id: uuid.UUID,
    body: AssignBody,
    session: TenantSession,
    user: ManagerUser,
    clock: Annotated[Clock, Depends(get_clock)],
) -> WorkOrderDetail:
    return _run("assign", work_order_id, session, user, clock, body.model_dump())


@router.post(
    "/{work_order_id}/transitions/start",
    response_model=WorkOrderDetail,
    summary="Empezar la ejecución (T5, solo el técnico asignado)",
    responses=TRANSITION_RESPONSES,
)
def start(
    work_order_id: uuid.UUID,
    session: TenantSession,
    user: TechnicianUser,
    clock: Annotated[Clock, Depends(get_clock)],
) -> WorkOrderDetail:
    return _run("start", work_order_id, session, user, clock, {})


@router.post(
    "/{work_order_id}/transitions/submit",
    response_model=WorkOrderDetail,
    summary="Enviar a aprobación (T6, solo el técnico asignado)",
    responses={
        **TRANSITION_RESPONSES,
        422: {
            "model": ChecklistIncompleteResponse,
            "description": (
                "checklist_incomplete (ítems obligatorios o mediciones sin rellenar), "
                "photos_missing (menos de 3 fotos; con photos_count y photos_required) o "
                "signature_missing (la OT no está firmada). Orden: checklist, fotos, firma"
            ),
        },
    },
)
def submit(
    work_order_id: uuid.UUID,
    session: TenantSession,
    user: TechnicianUser,
    clock: Annotated[Clock, Depends(get_clock)],
) -> WorkOrderDetail:
    return _run("submit", work_order_id, session, user, clock, {})


@router.post(
    "/{work_order_id}/transitions/approve",
    response_model=WorkOrderDetail,
    summary="Aprobar y finalizar (T9; no la aprueba el técnico asignado). Genera el informe",
    responses={
        **TRANSITION_RESPONSES,
        409: {
            "model": ErrorResponse,
            "description": "invalid_transition o signature_integrity_error (con integrity_code)",
        },
        500: {"model": ErrorResponse, "description": "report_generation_failed"},
        503: {"model": ErrorResponse, "description": "storage_unavailable o report_busy"},
        422: {
            "model": ChecklistIncompleteResponse,
            "description": (
                "checklist_incomplete, photos_missing o signature_missing: mismas "
                "comprobaciones y mismo orden que submit"
            ),
        },
    },
)
def approve(
    work_order_id: uuid.UUID,
    session: TenantSession,
    user: ManagerUser,
    clock: Annotated[Clock, Depends(get_clock)],
    storage: Annotated[Storage, Depends(get_storage)],
    renderer: Annotated[reports.Renderer, Depends(reports.get_report_renderer)],
) -> WorkOrderDetail:
    return _run("approve", work_order_id, session, user, clock, {}, (storage, renderer))


@router.post(
    "/{work_order_id}/transitions/request-fix",
    response_model=WorkOrderDetail,
    summary="Pedir subsanación (T10; no la pide el técnico asignado): vuelve a en ejecución",
    responses={
        **TRANSITION_RESPONSES,
        422: {"model": ErrorResponse, "description": "validation_error"},
    },
)
def request_fix(
    work_order_id: uuid.UUID,
    body: RequestFixBody,
    session: TenantSession,
    user: ManagerUser,
    clock: Annotated[Clock, Depends(get_clock)],
) -> WorkOrderDetail:
    return _run("request-fix", work_order_id, session, user, clock, body.model_dump())
