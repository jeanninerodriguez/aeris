"""GET /technicians: técnicos activos de la empresa de la sesión. Solo admin y manager.

El tenant sale de la sesión (RLS); no hay parámetros de entrada. Solo se leen `id` y `name`.
"""

import uuid

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select

from aeris.auth.deps import require_roles
from aeris.errors import ErrorResponse
from aeris.models import AppUser
from aeris.tenancy import TenantSession

router = APIRouter(
    prefix="/technicians",
    tags=["technicians"],
    dependencies=[Depends(require_roles("admin", "manager"))],
    responses={
        401: {"model": ErrorResponse, "description": "unauthorized"},
        403: {"model": ErrorResponse, "description": "forbidden o csrf_failed"},
    },
)


class TechnicianOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str


@router.get("", response_model=list[TechnicianOut], summary="Listar técnicos")
def list_technicians(session: TenantSession) -> list[TechnicianOut]:
    """Usuarios activos con rol técnico de la empresa de la sesión, por nombre."""
    rows = session.execute(
        select(AppUser.id, AppUser.name)
        .where(AppUser.roles.contains(["technician"]), AppUser.active.is_(True))
        .order_by(AppUser.name, AppUser.id)
    ).all()
    return [TechnicianOut(id=r.id, name=r.name) for r in rows]
