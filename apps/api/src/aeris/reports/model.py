"""Datos del informe PDF como valores inmutables (sin BD ni FastAPI).

`ReportData` lleva los hechos tal cual salen de la BD (fechas con zona, medidas en Decimal); el
formato visible (hora de Madrid, comas decimales, textos) lo pone `render`. `ReportImages` lleva
las imágenes YA recodificadas (`reports.images`), o None cuando una no está disponible.
"""

import uuid
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal


def report_number(work_order_id: uuid.UUID) -> str:
    """Número de OT que se imprime y nombra el archivo (no hay columna de número)."""
    return work_order_id.hex[:8].upper()


@dataclass(frozen=True)
class CompanyData:
    name: str
    tax_id: str


@dataclass(frozen=True)
class CustomerData:
    name: str
    tax_id: str | None
    contact_name: str | None


@dataclass(frozen=True)
class InstallationData:
    name: str
    address_line: str
    postal_code: str | None
    city: str | None


@dataclass(frozen=True)
class EquipmentData:
    typology: str
    brand: str | None
    model: str | None
    serial_number: str | None
    location: str | None


@dataclass(frozen=True)
class ChecklistLine:
    label: str  # ya en español (sale de la plantilla guardada en la OT)
    result: str  # ok | incident | na
    observation: str | None


@dataclass(frozen=True)
class MeasurementLine:
    code: str  # supply_air_temp_c | return_air_temp_c | air_speed_ms
    value: Decimal | None  # None = «No medido»


@dataclass(frozen=True)
class PhotoData:
    id: uuid.UUID
    captured_at: datetime
    sha256: str


@dataclass(frozen=True)
class SignatureData:
    signer_name: str
    signer_role: str
    signed_at: datetime
    snapshot_sha256: str


@dataclass(frozen=True)
class ReportData:
    work_order_id: uuid.UUID
    work_order_type: str
    scheduled_date: date | None
    started_at: datetime | None
    submitted_at: datetime | None
    company: CompanyData
    customer: CustomerData
    installation: InstallationData
    equipment: tuple[EquipmentData, ...]
    technician_name: str
    checklist: tuple[ChecklistLine, ...]
    measurements: tuple[MeasurementLine, ...]
    photos: tuple[PhotoData, ...]
    signature: SignatureData
    approver_name: str
    approved_at: datetime
    # El parte ya no coincide con la instantánea firmada (cambios tras una subsanación).
    changed_after_signature: bool


@dataclass(frozen=True)
class ReportImages:
    photos: Mapping[uuid.UUID, bytes | None]
    signature: bytes | None
