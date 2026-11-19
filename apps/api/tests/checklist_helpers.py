"""Utilidades de los tests del checklist de la OT (solo funciones)."""

from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from tests.conftest import TENANT_A
from tests.test_auth_http import csrf
from tests.wo_helpers import PATH, Site, insert_work_order, make_site, new_user

TECH = "{technician}"
ITEMS = [
    "filters",
    "condensate_tray_drain",
    "condensate_pump",
    "indoor_coil_cleaning",
    "outdoor_coil_fan",
    "pipe_insulation",
    "electrical_connections",
    "noise_vibration",
    "remote_control",
]
MEASUREMENTS = ("supply_air_temp_c", "return_air_temp_c", "air_speed_ms")


def checklist_url(wo_id: str) -> str:
    return f"{PATH}/{wo_id}/checklist"


def split_site(admin: Engine, tenant: str = TENANT_A, equipment_count: int = 2) -> Site:
    """Empresa ficticia cuyos equipos son todos split de pared."""
    site = make_site(admin, tenant, equipment_count)
    set_typology(admin, site.equipment, "wall_split")
    return site


def set_typology(admin: Engine, equipment: list[str], typology: str) -> None:
    with admin.begin() as conn:
        for equipment_id in equipment:
            conn.execute(
                text("UPDATE equipment SET typology = :y WHERE id = :i"),
                {"y": typology, "i": equipment_id},
            )


def set_has_checklist(admin: Engine, wo_id: str, value: bool) -> None:
    with admin.begin() as conn:
        conn.execute(
            text("UPDATE work_order SET has_checklist = :v WHERE id = :i"), {"v": value, "i": wo_id}
        )


def make_checklist_wo(
    admin: Engine, status: str = "in_progress", tenant: str = TENANT_A
) -> tuple[str, dict[str, str]]:
    """OT preventiva con checklist, de equipos split, asignada a un técnico nuevo."""
    technician = new_user(admin, TECH, tenant)
    wo = insert_work_order(
        admin, split_site(admin, tenant), status=status, technician=technician["id"]
    )
    return wo, technician


def put(api: TestClient, wo_id: str, body: dict[str, Any] | None = None) -> Any:
    return api.put(checklist_url(wo_id), json=body if body is not None else {}, headers=csrf(api))


def put_raw(api: TestClient, wo_id: str, content: str) -> Any:
    headers = {**csrf(api), "content-type": "application/json"}
    return api.put(checklist_url(wo_id), content=content, headers=headers)


def answer(code: str, result: str = "ok", observation: str | None = None) -> dict[str, Any]:
    body: dict[str, Any] = {"item_code": code, "result": result}
    if observation is not None:
        body["observation"] = observation
    return body


def checklist_row(admin: Engine, wo_id: str) -> Any:
    with admin.connect() as conn:
        return (
            conn.execute(text("SELECT * FROM wo_checklist WHERE work_order_id = :w"), {"w": wo_id})
            .mappings()
            .one_or_none()
        )


def answer_rows(admin: Engine, wo_id: str) -> dict[str, Any]:
    with admin.connect() as conn:
        rows = conn.execute(
            text("SELECT * FROM wo_checklist_answer WHERE work_order_id = :w"), {"w": wo_id}
        ).mappings()
        return {row["item_code"]: row for row in rows}


def save_audits(admin: Engine, wo_id: str) -> list[Any]:
    with admin.connect() as conn:
        return list(
            conn.execute(
                text(
                    "SELECT user_id, entity, action_type, delta_payload FROM audit_log "
                    "WHERE entity = 'work_order' AND entity_id = :i "
                    "AND action_type = 'checklist.save' ORDER BY timestamp_utc, id"
                ),
                {"i": wo_id},
            ).mappings()
        )
