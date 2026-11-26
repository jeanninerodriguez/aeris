"""Esquemas de la API de órdenes de trabajo (entrada y salida)."""

import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, field_validator

from aeris.validation import Optional2000, Optional5000, Required2000

WorkOrderType = Literal["preventive", "corrective", "installation"]
WorkOrderStatus = Literal[
    "pending", "assigned", "in_progress", "pending_approval", "completed", "cancelled"
]
Criticality = Literal["low", "medium", "high"]
Block = Literal["photos", "measurements", "observations", "materials"]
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

MAX_EQUIPMENT_PER_WORK_ORDER = 50


class WorkOrderCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    installation_id: uuid.UUID
    type: WorkOrderType
    equipment_ids: Annotated[
        list[uuid.UUID], Field(min_length=1, max_length=MAX_EQUIPMENT_PER_WORK_ORDER)
    ]
    involves_refrigerant: StrictBool
    has_checklist: StrictBool
    criticality: Criticality | None = None
    reason: Optional2000 = None
    description: Optional5000 = None

    @field_validator("equipment_ids")
    @classmethod
    def _unique(cls, value: list[uuid.UUID]) -> list[uuid.UUID]:
        if len(set(value)) != len(value):
            raise ValueError("equipos repetidos")
        return value


class AssignBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    technician_id: uuid.UUID
    scheduled_date: date


class RequestFixBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: Required2000
    unlocked_blocks: Annotated[list[Block], Field(min_length=1)]

    @field_validator("unlocked_blocks")
    @classmethod
    def _dedupe(cls, value: list[Block]) -> list[Block]:
        # Sin repetidos y en el orden recibido.
        return list(dict.fromkeys(value))


class WorkOrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    installation_id: uuid.UUID
    type: WorkOrderType
    status: WorkOrderStatus
    assigned_technician_id: uuid.UUID | None
    scheduled_date: date | None
    involves_refrigerant: bool
    has_checklist: bool
    criticality: Criticality | None
    reason: str | None
    description: str | None
    created_by: uuid.UUID
    assigned_at: datetime | None
    started_at: datetime | None
    submitted_at: datetime | None
    closed_at: datetime | None
    unlocked_blocks: list[Block]
    created_at: datetime
    updated_at: datetime


class InstallationSummary(BaseModel):
    """Lo mínimo de la instalación que necesita quien ejecuta la OT (sin contacto ni accesos)."""

    id: uuid.UUID
    name: str
    address_line: str
    postal_code: str | None
    city: str | None


class EquipmentSummary(BaseModel):
    """Lo mínimo del equipo que necesita quien ejecuta la OT (sin número de serie)."""

    id: uuid.UUID
    typology: Typology
    brand: str | None
    model: str | None
    location: str | None


class WorkOrderDetail(WorkOrderOut):
    """Detalle de una OT con cliente, instalación y equipos reducidos.

    Es el mismo para todos los roles: no lleva NIF, contactos, notas de acceso ni número de serie
    (el técnico no tiene otro modo de leer clientes, instalaciones o equipos).
    """

    customer_name: str
    installation: InstallationSummary
    equipment: list[EquipmentSummary]
    # Finalizada y con informe guardado: hay algo que descargar en GET .../report.
    has_report: bool


class WorkOrderListItem(WorkOrderOut):
    """Fila del listado con lo mínimo para pintar la tarjeta de la OT (sin NIF ni contactos)."""

    customer_name: str
    installation_name: str
    installation_city: str | None
    equipment: list[EquipmentSummary]


class WorkOrderPage(BaseModel):
    items: list[WorkOrderListItem]
    total: int
    limit: int
    offset: int
