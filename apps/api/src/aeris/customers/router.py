"""GET/POST /customers y /installations. Solo admin y manager (el técnico recibe 403).

V0: sin PATCH ni DELETE (aeris_app solo tiene SELECT e INSERT). El tenant sale siempre de la
sesión; los cuerpos rechazan campos desconocidos (`extra="forbid"`).
"""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict, model_validator
from sqlalchemy import func, insert, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.sql.elements import ColumnElement

from aeris.auth.deps import require_roles
from aeris.errors import ApiError, ErrorResponse
from aeris.models import Customer, Installation
from aeris.pagination import Pagination
from aeris.tenancy import TenantSession, get_tenant_id
from aeris.validation import (
    CustomerSearch,
    Optional12,
    Optional30,
    Optional100,
    Optional200,
    Optional254,
    Optional2000,
    Optional5000,
    Required200,
    Required300,
    TaxId,
)

_GUARD = [Depends(require_roles("admin", "manager"))]
_ERRORS: dict[int | str, dict[str, object]] = {
    401: {"model": ErrorResponse, "description": "unauthorized"},
    403: {"model": ErrorResponse, "description": "forbidden o csrf_failed"},
}

customers_router = APIRouter(
    prefix="/customers", tags=["customers"], dependencies=_GUARD, responses=_ERRORS
)
installations_router = APIRouter(
    prefix="/installations", tags=["installations"], dependencies=_GUARD, responses=_ERRORS
)

TENANT_TAX_ID_KEY = "customer_tenant_tax_id_key"


# ---------------------------------------------------------------- customers


class CustomerCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["company", "individual"]
    name: Required200
    # Mayúsculas y sin espacios; vacío pasa a None. Obligatorio si type es "company".
    tax_id: TaxId = None
    contact_name: Optional200 = None
    contact_phone: Optional30 = None
    contact_email: Optional254 = None
    report_language: Literal["es", "en"]

    @model_validator(mode="after")
    def company_needs_tax_id(self) -> "CustomerCreate":
        if self.type == "company" and self.tax_id is None:
            raise ValueError("tax_id obligatorio para empresas")
        return self


class CustomerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    type: Literal["company", "individual"]
    name: str
    tax_id: str | None
    contact_name: str | None
    contact_phone: str | None
    contact_email: str | None
    report_language: Literal["es", "en"]
    created_at: datetime
    updated_at: datetime


class CustomerPage(BaseModel):
    items: list[CustomerOut]
    total: int
    limit: int
    offset: int


@customers_router.get("", response_model=CustomerPage, summary="Listar clientes")
def list_customers(
    session: TenantSession,
    page: Pagination,
    q: Annotated[
        CustomerSearch | None,
        Query(
            description=(
                "Texto contenido en el nombre o el NIF del cliente, sin distinguir mayúsculas "
                "(las tildes sí se distinguen). De 2 a 100 caracteres tras recortar los espacios; "
                "%, _ y \\ se buscan como texto"
            ),
        ),
    ] = None,
    customer_type: Annotated[
        Literal["company", "individual"] | None,
        Query(alias="type", description="Solo los clientes de este tipo"),
    ] = None,
) -> CustomerPage:
    """Clientes de la empresa de la sesión, por nombre (sin distinguir mayúsculas).

    Los filtros son opcionales y se combinan con AND; `total` cuenta los clientes que los cumplen.
    """
    # RLS limita a la empresa de la sesión; los filtros solo pueden restringir más.
    filters: list[ColumnElement[bool]] = []
    if q is not None:
        # autoescape: %, _ y \ son texto. Un tax_id NULL nunca coincide.
        filters.append(
            or_(
                Customer.name.icontains(q, autoescape=True),
                Customer.tax_id.icontains(q, autoescape=True),
            )
        )
    if customer_type is not None:
        filters.append(Customer.type == customer_type)
    total = session.execute(select(func.count()).select_from(Customer).where(*filters)).scalar_one()
    rows = session.scalars(
        select(Customer)
        .where(*filters)
        .order_by(func.lower(Customer.name), Customer.id)
        .limit(page.limit)
        .offset(page.offset)
    ).all()
    return CustomerPage(
        items=[CustomerOut.model_validate(r) for r in rows],
        total=total,
        limit=page.limit,
        offset=page.offset,
    )


@customers_router.get(
    "/{customer_id}",
    response_model=CustomerOut,
    summary="Ver un cliente",
    responses={404: {"model": ErrorResponse, "description": "customer_not_found"}},
)
def get_customer(customer_id: uuid.UUID, session: TenantSession) -> CustomerOut:
    row = session.get(Customer, customer_id)  # RLS: los de otra empresa no existen
    if row is None:
        raise ApiError(404, "customer_not_found")
    return CustomerOut.model_validate(row)


@customers_router.post(
    "",
    status_code=201,
    response_model=CustomerOut,
    summary="Crear un cliente",
    responses={
        409: {"model": ErrorResponse, "description": "customer_tax_id_exists"},
        422: {"model": ErrorResponse, "description": "validation_error"},
    },
)
def create_customer(
    body: CustomerCreate, session: TenantSession, tenant_id: Annotated[str, Depends(get_tenant_id)]
) -> CustomerOut:
    try:
        row = session.execute(
            insert(Customer)
            .values(tenant_id=uuid.UUID(tenant_id), **body.model_dump())
            .returning(Customer)
        ).scalar_one()
        out = CustomerOut.model_validate(row)
        session.commit()
    except IntegrityError as err:
        constraint = getattr(getattr(err.orig, "diag", None), "constraint_name", None)
        session.rollback()
        if constraint == TENANT_TAX_ID_KEY:
            # Nada del error original: ni texto, ni parámetros, ni log (incluyen el NIF).
            raise ApiError(409, "customer_tax_id_exists") from None
        raise
    return out


# ---------------------------------------------------------------- installations


class InstallationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    customer_id: uuid.UUID
    name: Required200
    address_line: Required300
    postal_code: Optional12 = None
    city: Optional100 = None
    province: Optional100 = None
    building_use: Literal["residential", "commercial", "industrial", "other"]
    contact_name: Optional200 = None
    contact_phone: Optional30 = None
    access_notes: Optional2000 = None
    contract_text: Optional5000 = None


class InstallationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    customer_id: uuid.UUID
    name: str
    address_line: str
    postal_code: str | None
    city: str | None
    province: str | None
    building_use: Literal["residential", "commercial", "industrial", "other"]
    contact_name: str | None
    contact_phone: str | None
    access_notes: str | None
    contract_text: str | None
    created_at: datetime
    updated_at: datetime


class InstallationPage(BaseModel):
    items: list[InstallationOut]
    total: int
    limit: int
    offset: int


@installations_router.get("", response_model=InstallationPage, summary="Listar instalaciones")
def list_installations(
    session: TenantSession,
    page: Pagination,
    customer_id: Annotated[uuid.UUID | None, Query(description="Solo las de este cliente")] = None,
) -> InstallationPage:
    """Instalaciones de la empresa de la sesión, por nombre (sin distinguir mayúsculas)."""
    filters = [] if customer_id is None else [Installation.customer_id == customer_id]
    total = session.execute(
        select(func.count()).select_from(Installation).where(*filters)
    ).scalar_one()
    rows = session.scalars(
        select(Installation)
        .where(*filters)
        .order_by(func.lower(Installation.name), Installation.id)
        .limit(page.limit)
        .offset(page.offset)
    ).all()
    return InstallationPage(
        items=[InstallationOut.model_validate(r) for r in rows],
        total=total,
        limit=page.limit,
        offset=page.offset,
    )


@installations_router.get(
    "/{installation_id}",
    response_model=InstallationOut,
    summary="Ver una instalación",
    responses={404: {"model": ErrorResponse, "description": "installation_not_found"}},
)
def get_installation(installation_id: uuid.UUID, session: TenantSession) -> InstallationOut:
    row = session.get(Installation, installation_id)
    if row is None:
        raise ApiError(404, "installation_not_found")
    return InstallationOut.model_validate(row)


@installations_router.post(
    "",
    status_code=201,
    response_model=InstallationOut,
    summary="Crear una instalación",
    responses={
        404: {"model": ErrorResponse, "description": "customer_not_found"},
        422: {"model": ErrorResponse, "description": "validation_error"},
    },
)
def create_installation(
    body: InstallationCreate,
    session: TenantSession,
    tenant_id: Annotated[str, Depends(get_tenant_id)],
) -> InstallationOut:
    # Comprobación previa bajo RLS: un cliente de otra empresa es igual que uno inexistente.
    if session.get(Customer, body.customer_id) is None:
        raise ApiError(404, "customer_not_found")
    row = session.execute(
        insert(Installation)
        .values(tenant_id=uuid.UUID(tenant_id), **body.model_dump())
        .returning(Installation)
    ).scalar_one()
    out = InstallationOut.model_validate(row)
    session.commit()
    return out
