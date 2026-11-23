"""Comprobación de que la OT tiene lo exigible antes de firmar, enviar o aprobar.

La usan la firma (`signatures.service`), submit (T6) y approve (T9), con el mismo orden y los
mismos códigos: primero el checklist (422 `checklist_incomplete`, si la OT lo lleva) y después las
fotos (422 `photos_missing`, con `photos_count` y `photos_required`). La firma, que es lo último
que se exige en submit y approve, se comprueba en `state_machine`. Un 422 no cambia nada.
"""

from sqlalchemy.orm import Session

from aeris.checklists.service import missing_for_submit
from aeris.errors import ApiError
from aeris.evidence.service import MIN_PHOTOS, count_photos
from aeris.models import WorkOrder


def require_checklist_and_photos(session: Session, work_order: WorkOrder) -> None:
    gaps = missing_for_submit(session, work_order)
    if gaps is not None and (gaps[0] or gaps[1]):
        raise ApiError(
            422,
            "checklist_incomplete",
            {"missing_items": gaps[0], "missing_measurements": gaps[1]},
        )
    photos = count_photos(session, work_order)
    if photos < MIN_PHOTOS:
        raise ApiError(
            422, "photos_missing", {"photos_count": photos, "photos_required": MIN_PHOTOS}
        )
