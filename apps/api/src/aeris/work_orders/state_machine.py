"""Máquina de estados de la OT (V0): una tabla de transiciones; solo ella escribe `status`.

Transiciones del Maestro incluidas: T3 y T4 (assign), T5 (start), T6 (submit), T9 (approve) y
T10 (request-fix). Fuera de V0: T1 va en la creación; cancelar, «No realizada», reprogramar y la
aprobación automática (T8) llegan en etapas posteriores.

Orden de comprobaciones de `apply_transition`: actor (403) -> estado de partida (409) -> datos de
la acción (404/422). El rol general de cada acción lo exige el router antes de cargar la OT.

Submit (T6) y approve (T9) hacen las mismas comprobaciones (`_require_complete_and_signed`).
Submit (T6): si la OT tiene plantilla de checklist, exige los ítems `required` respondidos y las
tres mediciones no nulas; si falta algo, 422 `checklist_incomplete` con `missing_items` y
`missing_measurements`. Después exige al menos 3 fotos (422 `photos_missing`, con `photos_count`
y `photos_required`) y, por último, que la OT esté firmada (`wo_signature`); si no, 422
`signature_missing`. Se evalúa dentro de la transición, tras el FOR UPDATE de la OT y tras los
controles 403 y 409, y un 422 no cambia nada. Sin plantilla se omite solo el chequeo del checklist;
la firma se exige siempre. Approve repite ambas sobre la OT ya enviada, con los mismos códigos.
Approve deja además quién aprobó (`approved_by`). El informe no se genera aquí: lo hace el router
con `reports.service`, dentro de la misma transacción.
"""

import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, date, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from aeris.auth.deps import CurrentUser
from aeris.errors import ApiError
from aeris.models import AppUser, WorkOrder
from aeris.signatures.service import has_signature
from aeris.work_orders.completeness import require_checklist_and_photos

Params = dict[str, Any]
Builder = Callable[[Session, WorkOrder, Params, datetime], dict[str, Any]]


@dataclass(frozen=True)
class Transition:
    action: str
    code: str  # identificador en el Documento Maestro
    sources: frozenset[str]
    target: str
    roles: tuple[str, ...]
    build: Builder
    # Solo puede ejecutarla el técnico asignado (start y submit).
    assigned_only: bool = False
    # Nadie la ejecuta sobre una OT que tiene asignada a sí mismo (approve y request-fix).
    not_own: bool = False
    # Columna donde queda quién la ejecutó (approve: `approved_by`).
    actor_field: str | None = None


def _assign(session: Session, wo: WorkOrder, params: Params, now: datetime) -> dict[str, Any]:
    technician_id: uuid.UUID = params["technician_id"]
    # Solo id, roles y active: nunca password_hash. RLS limita la búsqueda a la empresa.
    row = session.execute(
        select(AppUser.id, AppUser.roles, AppUser.active).where(AppUser.id == technician_id)
    ).one_or_none()
    if row is None:
        raise ApiError(404, "technician_not_found")
    if not row.active or "technician" not in row.roles:
        raise ApiError(422, "invalid_technician")
    return {
        "assigned_technician_id": technician_id,
        "scheduled_date": params["scheduled_date"],
        "assigned_at": now,
    }


def _start(_s: Session, _w: WorkOrder, _p: Params, now: datetime) -> dict[str, Any]:
    return {"started_at": now}


def _require_complete_and_signed(session: Session, wo: WorkOrder) -> None:
    """Comprobaciones de T6 (submit) y T9 (approve): checklist completo, 3 fotos y firma.

    Corre tras el FOR UPDATE y los controles 403 y 409. Checklist primero (si la OT lo lleva),
    después las fotos (mínimo 3) y por último la firma (POST /work-orders/{id}/signature).
    Un 422 no cambia nada.
    """
    require_checklist_and_photos(session, wo)
    if not has_signature(session, wo):
        raise ApiError(422, "signature_missing")


def _submit(session: Session, wo: WorkOrder, _p: Params, now: datetime) -> dict[str, Any]:
    _require_complete_and_signed(session, wo)
    # Tras una subsanación, al reenviar se cierran los bloques desbloqueados.
    return {"submitted_at": now, "unlocked_blocks": []}


def _approve(session: Session, wo: WorkOrder, _p: Params, now: datetime) -> dict[str, Any]:
    # Mismas comprobaciones que submit (cambio de requisito del 23/11): no se aprueba lo que no
    # cumple lo que se exigió al enviar. Sin plantilla no hay checklist exigible; la firma, siempre.
    _require_complete_and_signed(session, wo)
    return {"closed_at": now}


def _request_fix(_s: Session, _w: WorkOrder, params: Params, _n: datetime) -> dict[str, Any]:
    return {"unlocked_blocks": list(params["unlocked_blocks"])}


_MANAGERS = ("admin", "manager")

TRANSITIONS: dict[str, Transition] = {
    t.action: t
    for t in (
        Transition(
            "assign", "T3/T4", frozenset({"pending", "assigned"}), "assigned", _MANAGERS, _assign
        ),
        Transition(
            "start", "T5", frozenset({"assigned"}), "in_progress", ("technician",), _start,
            assigned_only=True,
        ),
        Transition(
            "submit", "T6", frozenset({"in_progress"}), "pending_approval", ("technician",),
            _submit, assigned_only=True,
        ),
        Transition(
            "approve", "T9", frozenset({"pending_approval"}), "completed", _MANAGERS, _approve,
            not_own=True, actor_field="approved_by",
        ),
        Transition(
            "request-fix", "T10", frozenset({"pending_approval"}), "in_progress", _MANAGERS,
            _request_fix, not_own=True,
        ),
    )
}  # fmt: skip


def _jsonable(value: Any) -> Any:
    if isinstance(value, uuid.UUID):
        return str(value)
    if isinstance(value, datetime):
        return value.astimezone(UTC).isoformat()
    if isinstance(value, date):
        return value.isoformat()
    return value


def apply_transition(
    session: Session,
    wo: WorkOrder,
    transition: Transition,
    actor: CurrentUser,
    params: Params,
    now: datetime,
) -> dict[str, Any]:
    """Aplica la transición a la OT ya bloqueada (FOR UPDATE) y devuelve el delta de auditoría.

    No hace commit. La OT debe haberse cargado con la visibilidad del actor.
    """
    is_assigned = wo.assigned_technician_id == actor.user_id
    if transition.assigned_only and not is_assigned:
        raise ApiError(403, "forbidden")
    if transition.not_own and is_assigned:
        raise ApiError(403, "forbidden")
    if wo.status not in transition.sources:
        raise ApiError(409, "invalid_transition")

    values = {"status": transition.target, **transition.build(session, wo, params, now)}
    if transition.actor_field is not None:
        values[transition.actor_field] = actor.user_id
    changed = {
        field: {"from": _jsonable(getattr(wo, field)), "to": _jsonable(new)}
        for field, new in values.items()
        if field != "status"
    }
    delta: dict[str, Any] = {
        "from_status": wo.status,
        "to_status": transition.target,
        "changed": changed,
    }
    if "reason" in params:
        delta["reason"] = params["reason"]
    for field, new in values.items():
        setattr(wo, field, new)
    session.flush()
    session.refresh(wo)  # recoge updated_at, que fija el trigger
    return delta
