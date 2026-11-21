"""Lectura y guardado del checklist de una OT.

La plantilla es un archivo versionado (no está en la BD). La fila `wo_checklist` guarda el código
y la versión con que se creó y esa versión manda al leer y al validar. Una OT sin fila ve el
esqueleto de la plantilla vigente, sin que se escriba nada.

Orden de comprobaciones del PUT (el 401/403 de rol y el 422 de forma del cuerpo salen antes, de las
dependencias de FastAPI): 404 OT -> 404 plantilla -> 403 escritura -> 409 estado -> bloqueo por
firma (409 checklist_locked) -> 422 ítems. Con firma y sin subsanación abierta el bloqueo va antes
de validar los ítems (un ítem inválido cuenta como cambio); con subsanación abierta se valida
primero (422) y después se aplica el bloqueo según `work_order.unlocked_blocks`.
"""

import uuid
from decimal import Decimal
from typing import Any

from sqlalchemy import exists, insert, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from aeris.auth.deps import CurrentUser
from aeris.checklists.schemas import (
    ChecklistItemOut,
    ChecklistOut,
    ChecklistSave,
    ItemLabel,
)
from aeris.checklists.templates import (
    ChecklistTemplate,
    TemplateNotFoundError,
    load_template,
    template_for_work_order,
)
from aeris.common.formatting import measurement_text
from aeris.errors import ApiError
from aeris.models import WoChecklist, WoChecklistAnswer, WorkOrder, WoSignature

MEASUREMENTS = ("supply_air_temp_c", "return_air_temp_c", "air_speed_ms")


def resolve_template(session: Session, work_order: WorkOrder) -> ChecklistTemplate:
    """Plantilla vigente de la OT o 404 checklist_not_found si no lleva checklist."""
    try:
        return template_for_work_order(session, work_order)
    except TemplateNotFoundError:
        raise ApiError(404, "checklist_not_found") from None


def _checklist_row(session: Session, work_order: WorkOrder) -> WoChecklist | None:
    return session.scalars(
        select(WoChecklist).where(WoChecklist.work_order_id == work_order.id)
    ).one_or_none()


def _answers(session: Session, work_order: WorkOrder) -> dict[str, WoChecklistAnswer]:
    rows = session.scalars(
        select(WoChecklistAnswer).where(WoChecklistAnswer.work_order_id == work_order.id)
    )
    return {row.item_code: row for row in rows}


def _template_of(row: WoChecklist | None, current: ChecklistTemplate) -> ChecklistTemplate:
    """Plantilla de la fila guardada (su versión), o la vigente si aún no hay fila.

    Pendiente de E5: si el archivo de la versión guardada falta, `load_template` lanza
    TemplateNotFoundError y la API responde 500 genérico (dato corrupto, no un caso de uso).
    """
    if row is None:
        return current
    return load_template(row.template_code, row.template_version)


def _build(
    template: ChecklistTemplate, row: WoChecklist | None, answers: dict[str, WoChecklistAnswer]
) -> ChecklistOut:
    def number(name: str) -> float | None:
        value: Decimal | None = getattr(row, name) if row is not None else None
        return None if value is None else float(value)

    items = []
    for item in template.items:
        saved = answers.get(item.code)
        items.append(
            ChecklistItemOut(
                code=item.code,
                label=ItemLabel(es=item.label.es, en=item.label.en),
                response_type=item.response_type,
                required=item.required,
                result=saved.result if saved else None,  # type: ignore[arg-type]
                observation=saved.observation if saved else None,
            )
        )
    return ChecklistOut(
        template_code=template.code,
        template_version=template.version,
        items=items,
        supply_air_temp_c=number("supply_air_temp_c"),
        return_air_temp_c=number("return_air_temp_c"),
        air_speed_ms=number("air_speed_ms"),
    )


def get_checklist(session: Session, work_order: WorkOrder) -> ChecklistOut:
    current = resolve_template(session, work_order)
    row = _checklist_row(session, work_order)
    return _build(_template_of(row, current), row, _answers(session, work_order))


def _to_decimal(value: float | None) -> Decimal | None:
    """Medición del contrato (number) a Decimal para la BD; `repr` evita el ruido binario.

    Un valor entero (9.0) pasa como entero (9), como llegaba antes del cambio de tipo: así el delta
    de auditoría sigue diciendo "9".
    """
    if value is None:
        return None
    return Decimal(int(value)) if value.is_integer() else Decimal(repr(value))


def missing_for_submit(
    session: Session, work_order: WorkOrder
) -> tuple[list[str], list[str]] | None:
    """Qué falta para enviar la OT (T6): (ítems `required` sin respuesta, mediciones a NULL).

    None si la OT no lleva checklist (misma regla que GET y PUT, `template_for_work_order`). Si lo
    lleva, usa la plantilla de la fila guardada o la vigente si aún no hay fila. Ítems en el orden
    de la plantilla y mediciones en el de `MEASUREMENTS`. La OT debe llegar ya bloqueada.
    """
    try:
        current = template_for_work_order(session, work_order)
    except TemplateNotFoundError:
        return None
    row = _checklist_row(session, work_order)
    template = _template_of(row, current)
    answered = _answers(session, work_order)
    items = [i.code for i in template.items if i.required and i.code not in answered]
    measurements = [name for name in MEASUREMENTS if row is None or getattr(row, name) is None]
    return items, measurements


def can_write(user: CurrentUser, work_order: WorkOrder) -> bool:
    """Solo escribe el técnico asignado (con rol técnico)."""
    return "technician" in user.roles and work_order.assigned_technician_id == user.user_id


def _validate_answers(template: ChecklistTemplate, body: ChecklistSave) -> None:
    by_code = {item.code: item for item in template.items}
    for answer in body.answers:
        item = by_code.get(answer.item_code)
        if item is None:
            raise ApiError(422, "invalid_item_code")
        if answer.result == "na" and item.response_type != "ok_incidencia_na":
            raise ApiError(422, "na_not_allowed")


def _is_signed(session: Session, work_order: WorkOrder) -> bool:
    # Consulta local: importar signatures.service crearía un ciclo.
    return bool(session.scalar(select(exists().where(WoSignature.work_order_id == work_order.id))))


def _locked() -> ApiError:
    return ApiError(409, "checklist_locked")


def _check_lock(
    open_blocks: set[str],
    answer_changes: list[tuple[Any, uuid.UUID | None, str | None, str | None]],
    measure_changes: dict[str, Decimal | None],
) -> None:
    """409 checklist_locked si hay un cambio no permitido por los bloques de la subsanación.

    Se llama solo con la OT firmada y con cambios. Sin bloques abiertos todo cambio es 409;
    `measurements` abre las mediciones y `observations` solo el texto de ítems ya respondidos;
    cambiar un `result` (o responder un ítem nuevo) es siempre 409.
    """
    if measure_changes and "measurements" not in open_blocks:
        raise _locked()
    for answer, previous_id, previous_result, _ in answer_changes:
        if (
            "observations" not in open_blocks
            or previous_id is None
            or previous_result != answer.result
        ):
            raise _locked()


def save_checklist(
    session: Session, user: CurrentUser, work_order: WorkOrder, body: ChecklistSave
) -> tuple[ChecklistOut, dict[str, Any] | None]:
    """Guarda lo recibido (upsert por ítem). Devuelve el estado completo y el delta de auditoría.

    El delta es None si el cuerpo no cambia nada: entonces no se escribe nada. Sin commit; la OT
    llega bloqueada (FOR UPDATE), así que no hay carreras entre dos guardados de la misma OT.
    """
    current = resolve_template(session, work_order)
    if not can_write(user, work_order):
        raise ApiError(403, "forbidden")
    if work_order.status != "in_progress":
        raise ApiError(409, "work_order_not_editable")
    row = _checklist_row(session, work_order)
    template = _template_of(row, current)
    signed = _is_signed(session, work_order)
    open_blocks = set(work_order.unlocked_blocks or []) if signed else set()
    if signed and not open_blocks:
        try:
            _validate_answers(template, body)
        except ApiError:
            raise _locked() from None  # un ítem inválido no es un PUT idéntico
    else:
        _validate_answers(template, body)

    saved = _answers(session, work_order)
    # (respuesta nueva, id de la fila previa, resultado previo, observación previa): valores
    # copiados antes de escribir, porque el ORM recarga la fila tras el UPDATE.
    answer_changes: list[tuple[Any, uuid.UUID | None, str | None, str | None]] = []
    for answer in body.answers:
        previous = saved.get(answer.item_code)
        if (
            previous is None
            or previous.result != answer.result
            or previous.observation != answer.observation
        ):
            answer_changes.append(
                (
                    answer,
                    previous.id if previous else None,
                    previous.result if previous else None,
                    previous.observation if previous else None,
                )
            )
    measure_changes: dict[str, Decimal | None] = {
        name: new
        for name in MEASUREMENTS
        if name in body.model_fields_set
        and (new := _to_decimal(getattr(body, name)))
        != (getattr(row, name) if row is not None else None)
    }
    if not answer_changes and not measure_changes:
        return _build(template, row, saved), None
    if signed:
        _check_lock(open_blocks, answer_changes, measure_changes)

    if row is None:
        session.execute(
            pg_insert(WoChecklist)
            .values(
                tenant_id=user.tenant_id,
                work_order_id=work_order.id,
                template_code=template.code,
                template_version=template.version,
            )
            .on_conflict_do_nothing(index_elements=["tenant_id", "work_order_id"])
        )
        row = session.execute(
            select(WoChecklist)
            .where(WoChecklist.work_order_id == work_order.id)
            .execution_options(populate_existing=True)
        ).scalar_one()
    old_measures = {name: getattr(row, name) for name in measure_changes}
    if measure_changes:
        session.execute(update(WoChecklist).where(WoChecklist.id == row.id).values(measure_changes))
    for answer, previous_id, _, _ in answer_changes:
        if previous_id is None:
            session.execute(
                insert(WoChecklistAnswer).values(
                    tenant_id=user.tenant_id,
                    work_order_id=work_order.id,
                    item_code=answer.item_code,
                    result=answer.result,
                    observation=answer.observation,
                )
            )
        else:
            session.execute(
                update(WoChecklistAnswer)
                .where(WoChecklistAnswer.id == previous_id)
                .values(result=answer.result, observation=answer.observation)
            )
    session.expire_all()
    row = _checklist_row(session, work_order)
    delta: dict[str, Any] = {
        "template_code": template.code,
        "template_version": template.version,
        "answers": [
            {
                "item_code": answer.item_code,
                "from": previous_result,
                "to": answer.result,
                # Solo si cambió el texto, nunca el texto (puede llevar datos personales).
                "observation_changed": previous_observation != answer.observation,
            }
            for answer, _, previous_result, previous_observation in answer_changes
        ],
        "measurements": [
            {
                "field": name,
                "from": measurement_text(old_measures[name]),
                "to": measurement_text(new),
            }
            for name, new in measure_changes.items()
        ],
    }
    return _build(template, row, _answers(session, work_order)), delta
