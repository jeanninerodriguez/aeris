"""Modelos SQLAlchemy base (migraciones 0001 a 0009).

El esquema real lo crea la migración 0001 (SQL explícito: RLS, permisos y funciones). Estos
modelos describen las mismas tablas para el código de la aplicación; un test comprueba que sus
columnas coinciden con las de la base de datos migrada.
"""

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import Boolean, Date, DateTime, Integer, LargeBinary, Numeric, Text, func, text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, deferred, mapped_column


class Base(DeclarativeBase):
    pass


def _id() -> Mapped[uuid.UUID]:
    return mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )


def _tenant_id() -> Mapped[uuid.UUID]:
    return mapped_column(UUID(as_uuid=True), nullable=False)


def _ts() -> Mapped[datetime]:
    return mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class Tenant(Base):
    __tablename__ = "tenant"

    id: Mapped[uuid.UUID] = _id()
    name: Mapped[str] = mapped_column(Text)
    tax_id: Mapped[str] = mapped_column(Text)
    logo_key: Mapped[str | None] = mapped_column(Text)
    auto_approval_enabled: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    created_at: Mapped[datetime] = _ts()
    updated_at: Mapped[datetime] = _ts()


class AppUser(Base):
    """Tabla `app_user` (no `user`: palabra reservada de PostgreSQL)."""

    __tablename__ = "app_user"

    id: Mapped[uuid.UUID] = _id()
    tenant_id: Mapped[uuid.UUID] = _tenant_id()
    name: Mapped[str] = mapped_column(Text)
    email: Mapped[str] = mapped_column(Text)
    # aeris_app no tiene SELECT sobre password_hash, failed_login_count ni locked_until
    # (migración 0006): solo las funciones de aeris_auth y aeris_owner las leen. Siguen
    # mapeadas pero diferidas, para que select(AppUser) no las pida.
    password_hash: Mapped[str | None] = mapped_column(Text, deferred=True)
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    roles: Mapped[list[str]] = mapped_column(ARRAY(Text))
    # Sin DEFAULT en BD (P11): la aplicación fija es / bar al crear el usuario.
    language: Mapped[str] = mapped_column(Text)
    pressure_unit: Mapped[str] = mapped_column(Text)
    # Solo las funciones de BD (aeris_auth) las leen y modifican (ver nota de password_hash).
    failed_login_count: Mapped[int] = mapped_column(
        Integer, server_default=text("0"), deferred=True
    )
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), deferred=True)
    created_at: Mapped[datetime] = _ts()
    updated_at: Mapped[datetime] = _ts()


class Credential(Base):
    __tablename__ = "credential"

    id: Mapped[uuid.UUID] = _id()
    tenant_id: Mapped[uuid.UUID] = _tenant_id()
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    type: Mapped[str] = mapped_column(Text)
    number: Mapped[str] = mapped_column(Text)
    category: Mapped[str | None] = mapped_column(Text)
    expires_on: Mapped[date | None] = mapped_column(Date)
    created_at: Mapped[datetime] = _ts()
    updated_at: Mapped[datetime] = _ts()


class AuditLog(Base):
    """Solo inserción: la aplicación no tiene UPDATE ni DELETE (updated_at = created_at)."""

    __tablename__ = "audit_log"

    id: Mapped[uuid.UUID] = _id()
    tenant_id: Mapped[uuid.UUID] = _tenant_id()
    user_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    timestamp_utc: Mapped[datetime] = _ts()
    entity: Mapped[str] = mapped_column(Text)
    entity_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    action_type: Mapped[str] = mapped_column(Text)
    delta_payload: Mapped[dict[str, Any]] = mapped_column(JSONB)
    created_at: Mapped[datetime] = _ts()
    updated_at: Mapped[datetime] = _ts()


class SyncOperation(Base):
    """Solo inserción. `UNIQUE (tenant_id, op_id)` da la idempotencia del push."""

    __tablename__ = "sync_operation"

    id: Mapped[uuid.UUID] = _id()
    tenant_id: Mapped[uuid.UUID] = _tenant_id()
    op_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    device_id: Mapped[str] = mapped_column(Text)
    received_at: Mapped[datetime] = _ts()
    result: Mapped[str] = mapped_column(Text)
    error_code: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = _ts()
    updated_at: Mapped[datetime] = _ts()


class RlsProbe(Base):
    """Tabla de prueba de RLS; se borra en la primera migración de E2."""

    __tablename__ = "rls_probe"

    id: Mapped[uuid.UUID] = _id()
    tenant_id: Mapped[uuid.UUID] = _tenant_id()
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = _ts()
    updated_at: Mapped[datetime] = _ts()


class AuthSession(Base):
    """Sesión opaca. Se guarda solo el hash SHA-256 (hex); se gestiona con funciones de BD."""

    __tablename__ = "auth_session"

    id: Mapped[uuid.UUID] = _id()
    tenant_id: Mapped[uuid.UUID] = _tenant_id()
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    token_hash: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = _ts()
    updated_at: Mapped[datetime] = _ts()
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Customer(Base):
    """Cliente. `tax_id` de un particular es dato personal: nunca en logs ni en errores."""

    __tablename__ = "customer"

    id: Mapped[uuid.UUID] = _id()
    tenant_id: Mapped[uuid.UUID] = _tenant_id()
    type: Mapped[str] = mapped_column(Text)
    name: Mapped[str] = mapped_column(Text)
    tax_id: Mapped[str | None] = mapped_column(Text)
    contact_name: Mapped[str | None] = mapped_column(Text)
    contact_phone: Mapped[str | None] = mapped_column(Text)
    contact_email: Mapped[str | None] = mapped_column(Text)
    report_language: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = _ts()
    updated_at: Mapped[datetime] = _ts()


class Installation(Base):
    __tablename__ = "installation"

    id: Mapped[uuid.UUID] = _id()
    tenant_id: Mapped[uuid.UUID] = _tenant_id()
    customer_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    name: Mapped[str] = mapped_column(Text)
    address_line: Mapped[str] = mapped_column(Text)
    postal_code: Mapped[str | None] = mapped_column(Text)
    city: Mapped[str | None] = mapped_column(Text)
    province: Mapped[str | None] = mapped_column(Text)
    building_use: Mapped[str] = mapped_column(Text)
    contact_name: Mapped[str | None] = mapped_column(Text)
    contact_phone: Mapped[str | None] = mapped_column(Text)
    access_notes: Mapped[str | None] = mapped_column(Text)
    contract_text: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = _ts()
    updated_at: Mapped[datetime] = _ts()


class Equipment(Base):
    __tablename__ = "equipment"

    id: Mapped[uuid.UUID] = _id()
    tenant_id: Mapped[uuid.UUID] = _tenant_id()
    installation_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    typology: Mapped[str] = mapped_column(Text)
    brand: Mapped[str | None] = mapped_column(Text)
    model: Mapped[str | None] = mapped_column(Text)
    serial_number: Mapped[str | None] = mapped_column(Text)
    location: Mapped[str | None] = mapped_column(Text)
    periodicity_months: Mapped[int] = mapped_column(Integer, server_default=text("6"))
    created_at: Mapped[datetime] = _ts()
    updated_at: Mapped[datetime] = _ts()


class WorkOrder(Base):
    """Orden de trabajo (V0). `status` solo lo cambia el módulo work_orders, por transiciones."""

    __tablename__ = "work_order"

    id: Mapped[uuid.UUID] = _id()
    tenant_id: Mapped[uuid.UUID] = _tenant_id()
    installation_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    type: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text)
    assigned_technician_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    scheduled_date: Mapped[date | None] = mapped_column(Date)
    involves_refrigerant: Mapped[bool] = mapped_column(Boolean)
    has_checklist: Mapped[bool] = mapped_column(Boolean)
    criticality: Mapped[str | None] = mapped_column(Text)
    reason: Mapped[str | None] = mapped_column(Text)
    description: Mapped[str | None] = mapped_column(Text)
    created_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    assigned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Quién aprobó (T9). NULL en las OT finalizadas antes de la migración 0011.
    approved_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    unlocked_blocks: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default=text("'{}'"))
    created_at: Mapped[datetime] = _ts()
    updated_at: Mapped[datetime] = _ts()


class WoEquipment(Base):
    """Equipo de una OT. `installation_id` es redundante: la FK compuesta lo hace coincidir."""

    __tablename__ = "wo_equipment"

    id: Mapped[uuid.UUID] = _id()
    tenant_id: Mapped[uuid.UUID] = _tenant_id()
    work_order_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    equipment_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    installation_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    position: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = _ts()
    updated_at: Mapped[datetime] = _ts()


class WoChecklist(Base):
    """Checklist de una OT (una por OT). Guarda código y versión de la plantilla usada."""

    __tablename__ = "wo_checklist"

    id: Mapped[uuid.UUID] = _id()
    tenant_id: Mapped[uuid.UUID] = _tenant_id()
    work_order_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    template_code: Mapped[str] = mapped_column(Text)
    template_version: Mapped[int] = mapped_column(Integer)
    supply_air_temp_c: Mapped[Decimal | None] = mapped_column(Numeric(6, 2))  # inyección, °C
    return_air_temp_c: Mapped[Decimal | None] = mapped_column(Numeric(6, 2))  # retorno, °C
    air_speed_ms: Mapped[Decimal | None] = mapped_column(Numeric(6, 2))  # m/s, >= 0
    created_at: Mapped[datetime] = _ts()
    updated_at: Mapped[datetime] = _ts()


class WoChecklistAnswer(Base):
    """Respuesta a un ítem de la plantilla (ok / incident / na). Incidencia exige observación."""

    __tablename__ = "wo_checklist_answer"

    id: Mapped[uuid.UUID] = _id()
    tenant_id: Mapped[uuid.UUID] = _tenant_id()
    work_order_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    item_code: Mapped[str] = mapped_column(Text)
    result: Mapped[str] = mapped_column(Text)
    observation: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = _ts()
    updated_at: Mapped[datetime] = _ts()


class WoSignature(Base):
    """Firma de una OT (una por OT). Solo inserción: la BD no admite UPDATE ni DELETE.

    `snapshot` es el JSON canónico tal cual (text, no jsonb) y los dos SHA-256 se comprueban en la
    BD. `signature_png` y `snapshot` son deferred (pesan hasta 200 KB y 1 MB): se cargan solo al
    acceder o con undefer(). `signed_at` lo fija el servidor y no tiene valor por defecto.
    """

    __tablename__ = "wo_signature"

    id: Mapped[uuid.UUID] = _id()
    tenant_id: Mapped[uuid.UUID] = _tenant_id()
    work_order_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    signer_name: Mapped[str] = mapped_column(Text)
    signer_role: Mapped[str] = mapped_column(Text)
    signed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    signed_by_user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    signature_png: Mapped[bytes] = deferred(mapped_column(LargeBinary))
    png_sha256: Mapped[str] = mapped_column(Text)
    snapshot: Mapped[str] = deferred(mapped_column(Text))
    snapshot_sha256: Mapped[str] = mapped_column(Text)
    snapshot_version: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = _ts()
    updated_at: Mapped[datetime] = _ts()


class WoPhoto(Base):
    """Foto de una OT. El contenido vive en el almacenamiento S3; aquí solo su descripción.

    Sin UPDATE (la fila no cambia). Admite DELETE antes de la firma o con el bloque `photos`
    abierto (lo decide la API). `created_at` es la hora de subida; `captured_at_source` es
    `device` (hora del archivo del móvil) o `upload` (sin hora fiable: se usa la de subida).
    """

    __tablename__ = "wo_photo"

    id: Mapped[uuid.UUID] = _id()
    tenant_id: Mapped[uuid.UUID] = _tenant_id()
    work_order_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    storage_key: Mapped[str] = mapped_column(Text)
    sha256: Mapped[str] = mapped_column(Text)
    size_bytes: Mapped[int] = mapped_column(Integer)
    width: Mapped[int] = mapped_column(Integer)
    height: Mapped[int] = mapped_column(Integer)
    content_type: Mapped[str] = mapped_column(Text)
    captured_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    captured_at_source: Mapped[str] = mapped_column(Text)
    uploaded_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    created_at: Mapped[datetime] = _ts()
    updated_at: Mapped[datetime] = _ts()


class WoReport(Base):
    """Informe definitivo de una OT. El PDF vive en el almacenamiento S3; aquí su descripción.

    Solo inserción (sin UPDATE ni DELETE) y un informe `final` por OT. `storage_key` la genera el
    servidor con un UUID propio y empieza por `{tenant_id}/`; `sha256` es el del PDF guardado.
    """

    __tablename__ = "wo_report"

    id: Mapped[uuid.UUID] = _id()
    tenant_id: Mapped[uuid.UUID] = _tenant_id()
    work_order_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    kind: Mapped[str] = mapped_column(Text)
    storage_key: Mapped[str] = mapped_column(Text)
    sha256: Mapped[str] = mapped_column(Text)
    size_bytes: Mapped[int] = mapped_column(Integer)
    generated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    generated_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    created_at: Mapped[datetime] = _ts()
    updated_at: Mapped[datetime] = _ts()
