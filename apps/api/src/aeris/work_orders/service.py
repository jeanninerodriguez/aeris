"""Consultas del módulo work_orders: visibilidad por rol, detalle reducido y alta de OT."""

import uuid
from typing import Any

from sqlalchemy import func, insert, select, text
from sqlalchemy.dialects.postgresql import aggregate_order_by
from sqlalchemy.orm import Session

from aeris.auth.deps import CurrentUser
from aeris.errors import ApiError
from aeris.models import Customer, Equipment, Installation, WoEquipment, WoReport, WorkOrder
from aeris.work_orders.schemas import (
    EquipmentSummary,
    InstallationSummary,
    WorkOrderCreate,
    WorkOrderDetail,
    WorkOrderListItem,
    WorkOrderOut,
    WorkOrderPage,
)


def sees_all(user: CurrentUser) -> bool:
    """Admin y gerente ven todas las OT de la empresa; el técnico solo las suyas."""
    return bool({"admin", "manager"} & set(user.roles))


def visibility_filters(user: CurrentUser) -> list[Any]:
    return [] if sees_all(user) else [WorkOrder.assigned_technician_id == user.user_id]


def load_work_order(
    session: Session, user: CurrentUser, work_order_id: uuid.UUID, *, lock: bool = False
) -> WorkOrder:
    """OT visible para el usuario; 404 si no existe, es de otra empresa o no es suya."""
    query = select(WorkOrder).where(WorkOrder.id == work_order_id, *visibility_filters(user))
    if lock:
        query = query.with_for_update()
    work_order = session.scalars(query).one_or_none()
    if work_order is None:
        raise ApiError(404, "work_order_not_found")
    return work_order


def _number_filter(prefix: str) -> Any:
    """OT cuyo número (ver report_number) empieza por `prefix`, ya validado como hexadecimal.

    Es un rango sobre el id: no lo convierte a texto.
    """
    return WorkOrder.id.between(
        uuid.UUID(hex=prefix.ljust(32, "0")), uuid.UUID(hex=prefix.ljust(32, "f"))
    )


def _customer_filter(term: str) -> Any:
    """OT en instalaciones de clientes cuyo nombre contiene `term` (comodines como texto)."""
    installations = (
        select(Installation.id)
        .join(Customer, Customer.id == Installation.customer_id)
        .where(Customer.name.icontains(term, autoescape=True))
        # El listado ya une estas tablas: la subconsulta no debe correlacionarse con ellas.
        .correlate(None)
    )
    return WorkOrder.installation_id.in_(installations)


def list_work_orders(
    session: Session,
    user: CurrentUser,
    *,
    status: str | None,
    number: str | None,
    customer: str | None,
    technician_id: uuid.UUID | None,
    limit: int,
    offset: int,
) -> WorkOrderPage:
    """Página de OT con cliente, instalación y equipos reducidos: 2 sentencias (datos y total)."""
    # La visibilidad va siempre; los filtros del cliente solo pueden restringirla (AND).
    filters = visibility_filters(user)
    if status is not None:
        filters.append(WorkOrder.status == status)
    if number is not None:
        filters.append(_number_filter(number))
    if customer is not None:
        filters.append(_customer_filter(customer))
    if technician_id is not None:
        filters.append(WorkOrder.assigned_technician_id == technician_id)
    total = session.execute(
        select(func.count()).select_from(WorkOrder).where(*filters)
    ).scalar_one()
    equipment = (
        select(
            func.coalesce(
                func.json_agg(
                    aggregate_order_by(
                        func.json_build_object(
                            "id",
                            Equipment.id,
                            "typology",
                            Equipment.typology,
                            "brand",
                            Equipment.brand,
                            "model",
                            Equipment.model,
                            "location",
                            Equipment.location,
                        ),
                        WoEquipment.position,
                    )
                ),
                text("'[]'::json"),
            )
        )
        .select_from(WoEquipment)
        .join(Equipment, Equipment.id == WoEquipment.equipment_id)
        .where(WoEquipment.work_order_id == WorkOrder.id)
        .correlate(WorkOrder)
        .scalar_subquery()
    )
    rows = session.execute(
        select(
            WorkOrder,
            Customer.name.label("customer_name"),
            Installation.name.label("installation_name"),
            Installation.city.label("installation_city"),
            equipment.label("equipment"),
        )
        .join(Installation, Installation.id == WorkOrder.installation_id)
        .join(Customer, Customer.id == Installation.customer_id)
        .where(*filters)
        .order_by(WorkOrder.created_at.desc(), WorkOrder.id)
        .limit(limit)
        .offset(offset)
    ).all()
    items = [
        WorkOrderListItem(
            **{name: getattr(row.WorkOrder, name) for name in WorkOrderOut.model_fields},
            customer_name=row.customer_name,
            installation_name=row.installation_name,
            installation_city=row.installation_city,
            equipment=[EquipmentSummary.model_validate(e) for e in row.equipment],
        )
        for row in rows
    ]
    return WorkOrderPage(items=items, total=total, limit=limit, offset=offset)


def _has_report(session: Session, work_order: WorkOrder) -> bool:
    """Finalizada y con informe: las mismas condiciones que exige la descarga."""
    if work_order.status != "completed":
        return False
    report = select(WoReport.id).where(
        WoReport.work_order_id == work_order.id, WoReport.kind == "final"
    )
    return bool(session.scalar(select(report.exists())))


def build_detail(session: Session, work_order: WorkOrder) -> WorkOrderDetail:
    """Detalle con solo las columnas permitidas de cliente, instalación y equipos."""
    customer_name, installation_name, address_line, postal_code, city = session.execute(
        select(
            Customer.name,
            Installation.name,
            Installation.address_line,
            Installation.postal_code,
            Installation.city,
        )
        .join(Installation, Installation.customer_id == Customer.id)
        .where(Installation.id == work_order.installation_id)
    ).one()
    equipment = session.execute(
        select(
            Equipment.id, Equipment.typology, Equipment.brand, Equipment.model, Equipment.location
        )
        .join(WoEquipment, WoEquipment.equipment_id == Equipment.id)
        .where(WoEquipment.work_order_id == work_order.id)
        .order_by(WoEquipment.position)
    ).all()
    return WorkOrderDetail(
        **{
            name: getattr(work_order, name)
            for name in WorkOrderDetail.model_fields
            if name not in ("customer_name", "installation", "equipment", "has_report")
        },
        customer_name=customer_name,
        installation=InstallationSummary(
            id=work_order.installation_id,
            name=installation_name,
            address_line=address_line,
            postal_code=postal_code,
            city=city,
        ),
        equipment=[EquipmentSummary.model_validate(r, from_attributes=True) for r in equipment],
        has_report=_has_report(session, work_order),
    )


def create_work_order(session: Session, user: CurrentUser, body: WorkOrderCreate) -> WorkOrder:
    """T1: OT en `pending` con sus equipos. Sin commit."""
    # Comprobaciones bajo RLS: lo de otra empresa es igual que lo inexistente.
    if (
        session.scalar(select(Installation.id).where(Installation.id == body.installation_id))
        is None
    ):
        raise ApiError(404, "installation_not_found")
    found = session.scalar(
        select(func.count())
        .select_from(Equipment)
        .where(
            Equipment.id.in_(body.equipment_ids),
            Equipment.installation_id == body.installation_id,
        )
    )
    if found != len(body.equipment_ids):
        raise ApiError(404, "equipment_not_found")
    work_order = session.execute(
        insert(WorkOrder)
        .values(
            tenant_id=user.tenant_id,
            status="pending",
            created_by=user.user_id,
            **body.model_dump(exclude={"equipment_ids"}),
        )
        .returning(WorkOrder)
    ).scalar_one()
    session.execute(
        insert(WoEquipment),
        [
            {
                "tenant_id": user.tenant_id,
                "work_order_id": work_order.id,
                "equipment_id": equipment_id,
                "installation_id": body.installation_id,
                "position": position,
            }
            for position, equipment_id in enumerate(body.equipment_ids, start=1)
        ],
    )
    return work_order
