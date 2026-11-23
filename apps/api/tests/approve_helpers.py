"""OT listas para aprobar en los tests de approve (con o sin plantilla, firma y checklist)."""

from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.orm import Session, sessionmaker

from tests.checklist_helpers import ITEMS, TECH, answer, put, split_site
from tests.wo_helpers import (
    add_photos,
    as_user,
    insert_work_order,
    make_site,
    new_user,
    sign_work_order,
)

VALUES = {"supply_air_temp_c": 12, "return_air_temp_c": 24, "air_speed_ms": 2.5}


def make_approvable(
    api: TestClient,
    admin: Engine,
    factory: sessionmaker[Session],
    *,
    template: bool = True,
    signed: bool = True,
    complete: bool = True,
    photos: int = 3,
) -> tuple[str, dict[str, str]]:
    """OT en `pending_approval`; devuelve (id, técnico asignado).

    `template`: equipos split (lleva checklist) o «ducted» (sin plantilla). `signed`: con firma.
    `complete`: el checklist estaba completo al firmar; si es False se deja una medición a NULL
    después de firmar (la OT firmada con el checklist incompleto no se puede crear por la API).
    `photos`: fotos que tiene la OT (firmar exige 3; submit y approve, también).
    """
    tech = new_user(admin, TECH)
    site = split_site(admin) if template else make_site(admin)
    wo = insert_work_order(admin, site, status="in_progress", technician=tech["id"])
    if template:
        as_user(api, tech)
        body = {"answers": [answer(code) for code in ITEMS], **VALUES}
        assert put(api, wo, body).status_code == 200
    if photos:
        add_photos(factory, wo, photos)
    if signed:
        sign_work_order(factory, wo, photos=0)
    with admin.begin() as conn:
        if template and not complete:
            conn.execute(
                text("UPDATE wo_checklist SET supply_air_temp_c = NULL WHERE work_order_id = :i"),
                {"i": wo},
            )
        conn.execute(
            text("UPDATE work_order SET status = 'pending_approval' WHERE id = :i"), {"i": wo}
        )
    return wo, tech
