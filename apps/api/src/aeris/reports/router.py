"""GET /work-orders/{id}/report: descarga del Informe de intervención, solo con sesión.

El PDF pasa por la API (el navegador nunca habla con el almacenamiento). Admin y gerente: cualquier
OT de su empresa; técnico: solo las suyas (`load_work_order`; las demás son 404). Solo con la OT
finalizada. Cada descarga se audita (`report.download`) antes de entregar el archivo.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Response

from aeris.audit.log import record_audit
from aeris.auth.deps import CurrentUser, require_roles
from aeris.errors import ErrorResponse
from aeris.evidence.storage import Storage, get_storage
from aeris.reports import service
from aeris.reports.model import report_number
from aeris.tenancy import TenantSession
from aeris.work_orders.service import load_work_order

router = APIRouter(prefix="/work-orders/{work_order_id}/report", tags=["reports"])

AnyUser = Annotated[CurrentUser, Depends(require_roles("admin", "manager", "technician"))]


@router.get(
    "",
    summary="Descargar el Informe de intervención (PDF) de una OT finalizada",
    response_class=Response,
    responses={
        200: {"content": {service.CONTENT_TYPE: {}}, "description": "Bytes del PDF guardado"},
        401: {"model": ErrorResponse, "description": "unauthorized"},
        403: {"model": ErrorResponse, "description": "forbidden"},
        404: {"model": ErrorResponse, "description": "work_order_not_found o report_not_found"},
        500: {"model": ErrorResponse, "description": "report_integrity_error"},
        503: {"model": ErrorResponse, "description": "storage_unavailable"},
    },
)
def download_report(
    work_order_id: uuid.UUID,
    session: TenantSession,
    storage: Annotated[Storage, Depends(get_storage)],
    user: AnyUser,
) -> Response:
    work_order = load_work_order(session, user, work_order_id)
    report = service.read_report(session, storage, work_order)
    # El nombre sale solo del identificador de la OT: sin datos del cliente.
    filename = f"informe-{report_number(work_order.id)}.pdf"
    record_audit(
        session,
        tenant_id=user.tenant_id,
        user_id=user.user_id,
        entity="work_order",
        entity_id=work_order.id,
        action_type="report.download",
        delta={"report_id": str(report.report_id), "sha256": report.sha256},
    )
    session.commit()  # sin auditoría confirmada no se entrega el archivo
    return Response(
        content=report.pdf,
        media_type=service.CONTENT_TYPE,
        headers={
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
            "Content-Security-Policy": "default-src 'none'",
            "Content-Disposition": f'attachment; filename="{filename}"',
        },
    )
