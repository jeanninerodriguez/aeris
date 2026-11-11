"""GET/POST /equipment. Solo admin y manager (el técnico recibe 403).

V0: sin PATCH ni DELETE (aeris_app solo tiene SELECT e INSERT). El tenant sale siempre de la
sesión; el cuerpo rechaza campos desconocidos (`extra="forbid"`).
"""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict, Field, StrictInt
from sqlalchemy import func, insert, select

from aeris.auth.deps import require_roles
from aeris.errors import ApiError, ErrorResponse
from aeris.models import Equipment, Installation
from aeris.pagination import Pagination
from aeris.tenancy import TenantSession, get_tenant_id
from aeris.validation import Optional100, Optional200

router = APIRouter(
    prefix="/equipment",
    tags=["equipment"],
    dependencies=[Depends(require_roles("admin", "manager"))],
    responses={
        401: {"model": ErrorResponse, "description": "unauthorized"},
        403: {"model": ErrorResponse, "description": "forbidden o csrf_failed"},
    },
)

Typology = Literal[
    "wall_split",
    "cassette",
    "ducted",
    "multisplit_vrv",
    "fancoil",
    "chiller",
    "ahu",
    "rooftop",
    "other",
]


class EquipmentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    installation_id: uuid.UUID
    typology: Typology
    brand: Optional100 = None
    model: Optional100 = None
    serial_number: Optional100 = None
    location: Optional200 = None
    # Plan de la empresa por equipo (meses); 6 por defecto.
    periodicity_months: Annotated[StrictInt, Field(gt=0, le=1200)] = 6


class EquipmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    installation_id: uuid.UUID
    typology: Typology
    brand: str | None
    model: str | None
    serial_number: str | None
    location: str | None
    periodicity_months: int
    created_at: datetime
    updated_at: datetime


class EquipmentPage(BaseModel):
    items: list[EquipmentOut]
    total: int
    limit: int
    offset: int


@router.get("", response_model=EquipmentPage, summary="Listar equipos")
def list_equipment(
    session: TenantSession,
    page: Pagination,
    installation_id: Annotated[
        uuid.UUID | None, Query(description="Solo los de esta instalación")
    ] = None,
) -> EquipmentPage:
    """Equipos de la empresa de la sesión, por marca y modelo (los vacíos al final)."""
    filters = [] if installation_id is None else [Equipment.installation_id == installation_id]
    total = session.execute(
        select(func.count()).select_from(Equipment).where(*filters)
    ).scalar_one()
    rows = session.scalars(
        select(Equipment)
        .where(*filters)
        .order_by(
            Equipment.brand.asc().nulls_last(), Equipment.model.asc().nulls_last(), Equipment.id
        )
        .limit(page.limit)
        .offset(page.offset)
    ).all()
    return EquipmentPage(
        items=[EquipmentOut.model_validate(r) for r in rows],
        total=total,
        limit=page.limit,
        offset=page.offset,
    )


@router.get(
    "/{equipment_id}",
    response_model=EquipmentOut,
    summary="Ver un equipo",
    responses={404: {"model": ErrorResponse, "description": "equipment_not_found"}},
)
def get_equipment(equipment_id: uuid.UUID, session: TenantSession) -> EquipmentOut:
    row = session.get(Equipment, equipment_id)
    if row is None:
        raise ApiError(404, "equipment_not_found")
    return EquipmentOut.model_validate(row)


@router.post(
    "",
    status_code=201,
    response_model=EquipmentOut,
    summary="Crear un equipo",
    responses={
        404: {"model": ErrorResponse, "description": "installation_not_found"},
        422: {"model": ErrorResponse, "description": "validation_error"},
    },
)
def create_equipment(
    body: EquipmentCreate,
    session: TenantSession,
    tenant_id: Annotated[str, Depends(get_tenant_id)],
) -> EquipmentOut:
    # Comprobación previa bajo RLS: una instalación de otra empresa es igual que una inexistente.
    if session.get(Installation, body.installation_id) is None:
        raise ApiError(404, "installation_not_found")
    row = session.execute(
        insert(Equipment)
        .values(tenant_id=uuid.UUID(tenant_id), **body.model_dump())
        .returning(Equipment)
    ).scalar_one()
    out = EquipmentOut.model_validate(row)
    session.commit()
    return out
