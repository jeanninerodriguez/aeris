"""Bloqueo del checklist tras la firma y desbloqueo por subsanación (S7 paso 2b).

Reglas (orden: 404 visibilidad, 403, 409 estado, 409 bloqueo, 422 ítems):
- Sin firma, el PUT se comporta como siempre.
- Con firma y sin subsanación abierta, cualquier cambio da 409 `checklist_locked`; un PUT idéntico
  da 200 sin escribir ni auditar.
- Con subsanación abierta (OT en ejecución y `unlocked_blocks` no vacío, el del último
  request-fix): `measurements` abre mediciones, `observations` abre observaciones de ítems; un
  cambio de `result` es 409 siempre; con solo `photos` o `materials` todo cambio es 409.
- El cuerpo del 409 no lleva `extra`, ni códigos de ítem ni datos de la OT.
"""

from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from tests.checklist_helpers import (
    ITEMS,
    MEASUREMENTS,
    TECH,
    answer,
    answer_rows,
    checklist_row,
    make_checklist_wo,
    put,
    save_audits,
)
from tests.conftest import TENANT_A, TENANT_B
from tests.test_signature_http import ready, sign, signature_row
from tests.wo_helpers import (
    MANAGER,
    MANAGER_TECH,
    as_user,
    new_user,
    transition,
    work_order_row,
)

CHANGES: dict[str, dict[str, Any]] = {
    "result": {"answers": [answer("filters", "incident", "Incidencia nueva")]},
    "measurement": {"supply_air_temp_c": 10},
    "observation": {"answers": [answer("filters", "ok", "Nota nueva del técnico")]},
}
SAME = {"answers": [answer(c) for c in ITEMS], "supply_air_temp_c": 12, "return_air_temp_c": 24,
        "air_speed_ms": 2.5}  # fmt: skip


def code_of(response: Any) -> str:
    """Código de error, o el estado HTTP si no hay error (así la aserción enseña la causa)."""
    body = response.json()
    return str(body["error"]["code"]) if "error" in body else f"http_{response.status_code}"


def signed(admin: Engine, api: TestClient) -> tuple[str, dict[str, str]]:
    """OT en ejecución con el checklist completo y ya firmada; sesión del técnico asignado."""
    wo, tech = ready(admin, api)
    assert sign(api, wo).status_code == 201
    return wo, tech


def request_fix(
    api: TestClient, admin: Engine, wo: str, tech: dict[str, str], blocks: list[str]
) -> None:
    """submit del técnico y request-fix de un gerente; vuelve a la sesión del técnico."""
    as_user(api, tech)
    assert transition(api, wo, "submit").status_code == 200
    as_user(api, new_user(admin, MANAGER))
    body = {"reason": "Revisar lo indicado.", "unlocked_blocks": blocks}
    assert transition(api, wo, "request-fix", body).status_code == 200
    as_user(api, tech)


def state(admin: Engine, wo: str) -> dict[str, Any]:
    """Lo que un PUT podría cambiar: mediciones, respuestas y filas de auditoría del guardado."""
    row = checklist_row(admin, wo)
    return {
        "measurements": {m: row[m] for m in MEASUREMENTS} if row else None,
        "answers": {c: (r["result"], r["observation"]) for c, r in answer_rows(admin, wo).items()},
        "audits": len(save_audits(admin, wo)),
    }


def assert_locked(response: Any) -> None:
    assert (response.status_code, code_of(response)) == (409, "checklist_locked"), response.text


# ---- 1. Sin firma: comportamiento de siempre (regresión)


@pytest.mark.parametrize("kind", list(CHANGES))
def test_unsigned_order_still_accepts_every_change(
    api: TestClient, tadmin: Engine, kind: str
) -> None:
    wo, _ = ready(tadmin, api)
    before = state(tadmin, wo)
    assert put(api, wo, CHANGES[kind]).status_code == 200
    after = state(tadmin, wo)
    assert after != before and after["audits"] == before["audits"] + 1


# ---- 2. Firma sin request-fix: todo bloqueado


@pytest.mark.parametrize("kind", list(CHANGES))
def test_signed_without_fix_rejects_every_change_and_leaves_db_intact(
    api: TestClient, tadmin: Engine, kind: str
) -> None:
    wo, _ = signed(tadmin, api)
    before = state(tadmin, wo)
    assert_locked(put(api, wo, CHANGES[kind]))
    assert state(tadmin, wo) == before


def test_signed_without_fix_identical_put_is_200_without_audit(
    api: TestClient, tadmin: Engine
) -> None:
    wo, _ = signed(tadmin, api)
    before = state(tadmin, wo)
    response = put(api, wo, SAME)
    assert response.status_code == 200, response.text
    assert state(tadmin, wo) == before
    assert put(api, wo, {}).status_code == 200  # cuerpo vacío: tampoco cambia nada
    assert state(tadmin, wo) == before


def test_signed_without_fix_a_second_rejected_put_changes_nothing_either(
    api: TestClient, tadmin: Engine
) -> None:
    wo, _ = signed(tadmin, api)
    before = state(tadmin, wo)
    mixed = {**CHANGES["measurement"], **CHANGES["observation"]}
    assert_locked(put(api, wo, mixed))  # cambio permitido mezclado con otro no: nada se escribe
    assert state(tadmin, wo) == before


# ---- 3 a 6. Subsanación abierta: qué abre cada bloque

# bloques del request-fix -> (cambio -> ¿permitido?)
MATRIX = [
    (["measurements"], {"measurement": True, "observation": False, "result": False}),
    (["observations"], {"measurement": False, "observation": True, "result": False}),
    (["measurements", "observations"], {"measurement": True, "observation": True, "result": False}),
    (["photos"], {"measurement": False, "observation": False, "result": False}),
    (["materials"], {"measurement": False, "observation": False, "result": False}),
    (["photos", "materials"], {"measurement": False, "observation": False, "result": False}),
]


@pytest.mark.parametrize("kind", ["measurement", "observation", "result"])
@pytest.mark.parametrize("blocks,allowed", MATRIX, ids=["+".join(b) for b, _ in MATRIX])
def test_open_fix_unlocks_only_what_the_blocks_say(
    api: TestClient, tadmin: Engine, blocks: list[str], allowed: dict[str, bool], kind: str
) -> None:
    wo, tech = signed(tadmin, api)
    request_fix(api, tadmin, wo, tech, blocks)
    before = state(tadmin, wo)
    response = put(api, wo, CHANGES[kind])
    if allowed[kind]:
        assert response.status_code == 200, response.text
        after = state(tadmin, wo)
        assert after != before and after["audits"] == before["audits"] + 1
    else:
        assert_locked(response)
        assert state(tadmin, wo) == before


@pytest.mark.parametrize("blocks", [["measurements"], ["photos"]])
def test_open_fix_identical_put_is_200_without_audit(
    api: TestClient, tadmin: Engine, blocks: list[str]
) -> None:
    wo, tech = signed(tadmin, api)
    request_fix(api, tadmin, wo, tech, blocks)
    before = state(tadmin, wo)
    assert put(api, wo, SAME).status_code == 200
    assert state(tadmin, wo) == before


@pytest.mark.parametrize("blocks", [["measurements"], ["measurements", "observations"]])
def test_measurements_block_allows_clearing_a_measurement_with_null(
    api: TestClient, tadmin: Engine, blocks: list[str]
) -> None:
    # Fija comportamiento: pasa hoy (el 200, el NULL y el from/to salen igual sin bloqueo).
    wo, tech = signed(tadmin, api)
    request_fix(api, tadmin, wo, tech, blocks)
    audits_before = len(save_audits(tadmin, wo))
    response = put(api, wo, {"air_speed_ms": None})
    assert response.status_code == 200, response.text
    row = checklist_row(tadmin, wo)
    assert row["air_speed_ms"] is None
    audits = save_audits(tadmin, wo)
    assert len(audits) == audits_before + 1
    assert audits[-1]["delta_payload"]["measurements"] == [
        {"field": "air_speed_ms", "from": "2.50", "to": None}
    ]


@pytest.mark.parametrize("value", [150, 10.123], ids=["out_of_range", "three_decimals"])
def test_measurements_block_invalid_measurement_is_422_not_409(
    api: TestClient, tadmin: Engine, value: float
) -> None:
    # 422 estándar de validación del cuerpo (Pydantic), antes que el bloqueo.
    wo, tech = signed(tadmin, api)
    request_fix(api, tadmin, wo, tech, ["measurements"])
    before = state(tadmin, wo)
    response = put(api, wo, {"supply_air_temp_c": value})
    assert (response.status_code, code_of(response)) == (422, "validation_error"), response.text
    assert state(tadmin, wo) == before


def test_observations_block_does_not_allow_clearing_a_measurement_with_null(
    api: TestClient, tadmin: Engine
) -> None:
    wo, tech = signed(tadmin, api)
    request_fix(api, tadmin, wo, tech, ["observations"])
    before = state(tadmin, wo)
    assert_locked(put(api, wo, {"air_speed_ms": None}))  # borrar también es cambiar
    assert state(tadmin, wo) == before


# ---- 7. Un cuerpo con `unlocked_blocks` no desbloquea nada


@pytest.mark.parametrize("fix_blocks", [None, ["photos"]], ids=["no_fix", "fix_photos"])
def test_body_with_unlocked_blocks_unlocks_nothing(
    api: TestClient, tadmin: Engine, fix_blocks: list[str] | None
) -> None:
    wo, tech = signed(tadmin, api)
    if fix_blocks:
        request_fix(api, tadmin, wo, tech, fix_blocks)
    before = state(tadmin, wo)
    payload = {"unlocked_blocks": ["measurements", "observations"], **CHANGES["measurement"]}
    response = put(api, wo, payload)
    assert response.status_code in (409, 422), response.text
    assert state(tadmin, wo) == before
    assert work_order_row(tadmin, wo)["unlocked_blocks"] == (fix_blocks or [])


# ---- 8. Segundo request-fix: mandan los bloques del último


def test_second_request_fix_replaces_the_blocks_of_the_first(
    api: TestClient, tadmin: Engine
) -> None:
    wo, tech = signed(tadmin, api)
    request_fix(api, tadmin, wo, tech, ["measurements"])
    assert put(api, wo, CHANGES["measurement"]).status_code == 200
    assert_locked(put(api, wo, CHANGES["observation"]))
    request_fix(api, tadmin, wo, tech, ["observations"])
    assert work_order_row(tadmin, wo)["unlocked_blocks"] == ["observations"]
    before = state(tadmin, wo)
    assert_locked(put(api, wo, {"supply_air_temp_c": 11}))
    assert state(tadmin, wo) == before
    assert put(api, wo, CHANGES["observation"]).status_code == 200


def test_second_request_fix_with_photos_closes_what_the_first_opened(
    api: TestClient, tadmin: Engine
) -> None:
    wo, tech = signed(tadmin, api)
    request_fix(api, tadmin, wo, tech, ["measurements", "observations"])
    request_fix(api, tadmin, wo, tech, ["photos"])
    before = state(tadmin, wo)
    for kind in CHANGES:
        assert_locked(put(api, wo, CHANGES[kind]))
    assert state(tadmin, wo) == before


# ---- 9. submit tras subsanar acepta la firma existente


def test_submit_after_fix_keeps_the_single_signature_and_clears_blocks(
    api: TestClient, tadmin: Engine
) -> None:
    wo, tech = signed(tadmin, api)
    first = signature_row(tadmin, wo)
    request_fix(api, tadmin, wo, tech, ["measurements"])
    assert put(api, wo, CHANGES["measurement"]).status_code == 200
    assert transition(api, wo, "submit").status_code == 200
    with tadmin.connect() as conn:
        count = conn.execute(
            text("SELECT count(*) FROM wo_signature WHERE work_order_id = :w"), {"w": wo}
        ).scalar_one()
    assert count == 1
    last = signature_row(tadmin, wo)
    assert (last["id"], last["snapshot_sha256"]) == (first["id"], first["snapshot_sha256"])
    row = work_order_row(tadmin, wo)
    assert row["status"] == "pending_approval" and row["unlocked_blocks"] == []
    again = sign(api, wo)
    assert (again.status_code, code_of(again)) == (409, "already_signed")


def test_after_submit_the_checklist_is_not_editable_by_state(
    api: TestClient, tadmin: Engine
) -> None:
    wo, tech = signed(tadmin, api)
    request_fix(api, tadmin, wo, tech, ["measurements"])
    assert transition(api, wo, "submit").status_code == 200
    response = put(api, wo, CHANGES["measurement"])
    assert (response.status_code, code_of(response)) == (409, "work_order_not_editable")


# ---- 10. Auditoría de mediciones: dos decimales, como la instantánea


def measurement_deltas(admin: Engine, wo: str) -> list[dict[str, tuple[Any, Any]]]:
    return [
        {m["field"]: (m["from"], m["to"]) for m in a["delta_payload"]["measurements"]}
        for a in save_audits(admin, wo)
    ]


def test_audit_measurements_use_two_decimals(api: TestClient, tadmin: Engine) -> None:
    wo, tech = make_checklist_wo(tadmin)
    as_user(api, tech)
    assert put(api, wo, {"supply_air_temp_c": 9}).status_code == 200
    assert put(api, wo, {"supply_air_temp_c": 9.5, "return_air_temp_c": 12}).status_code == 200
    first, second = measurement_deltas(tadmin, wo)
    assert first == {"supply_air_temp_c": (None, "9.00")}
    assert second == {"supply_air_temp_c": ("9.00", "9.50"), "return_air_temp_c": (None, "12.00")}


def test_audit_measurements_equal_the_snapshot_text(api: TestClient, tadmin: Engine) -> None:
    # El import va aquí: hasta la fase 2 `aeris.common.formatting` no existe y solo este test
    # falla por ImportError; los demás fallan (o no) por comportamiento.
    import json
    from decimal import Decimal

    from aeris.common.formatting import measurement_text

    wo, _ = signed(tadmin, api)
    snapshot = json.loads(signature_row(tadmin, wo)["snapshot"])["measurements"]
    fill_delta = measurement_deltas(tadmin, wo)[0]  # la del `fill` previo a la firma
    for field, value in (("supply_air_temp_c", "12"), ("return_air_temp_c", "24")):
        assert fill_delta[field] == (None, measurement_text(Decimal(value)))
        assert fill_delta[field][1] == snapshot[field]
    assert fill_delta["air_speed_ms"][1] == snapshot["air_speed_ms"] == "2.50"
    assert measurement_text(Decimal("9")) == "9.00" and measurement_text(None) is None


def test_audit_after_fix_has_two_decimals_and_no_free_text(api: TestClient, tadmin: Engine) -> None:
    wo, tech = signed(tadmin, api)
    request_fix(api, tadmin, wo, tech, ["measurements", "observations"])
    secret = "TEXTO-LIBRE-SECRETO"
    payload = {"supply_air_temp_c": 9.5, "answers": [answer("filters", "ok", secret)]}
    assert put(api, wo, payload).status_code == 200
    last = save_audits(tadmin, wo)[-1]["delta_payload"]
    assert last["measurements"] == [{"field": "supply_air_temp_c", "from": "12.00", "to": "9.50"}]
    assert secret not in str(last)


# ---- 11. Visibilidad y cuerpo del 409


def test_other_technician_gets_404_before_the_lock(api: TestClient, tadmin: Engine) -> None:
    wo, _ = signed(tadmin, api)
    other = new_user(tadmin, TECH)
    before = state(tadmin, wo)
    as_user(api, other)
    response = put(api, wo, CHANGES["measurement"])
    assert (response.status_code, code_of(response)) == (404, "work_order_not_found")
    assert state(tadmin, wo) == before


def test_not_assigned_manager_technician_gets_403_before_the_lock(
    api: TestClient, tadmin: Engine
) -> None:
    wo, _ = signed(tadmin, api)
    as_user(api, new_user(tadmin, MANAGER_TECH))
    response = put(api, wo, CHANGES["measurement"])
    assert (response.status_code, code_of(response)) == (403, "forbidden")


def test_locked_body_has_no_extra_and_no_order_or_item_data(
    api: TestClient, tadmin: Engine
) -> None:
    wo, _ = signed(tadmin, api)
    response = put(api, wo, CHANGES["result"])
    assert_locked(response)
    error = response.json()["error"]
    assert set(error) == {"code", "message", "request_id"}
    assert error["message"] == "checklist_locked"
    row = work_order_row(tadmin, wo)
    for secret in [*ITEMS, *MEASUREMENTS, wo, str(row["installation_id"]), TENANT_A, "incident"]:
        assert secret not in response.text, secret


# ---- 12. Orden de las comprobaciones


def test_order_unknown_order_is_404_before_anything(api: TestClient, tadmin: Engine) -> None:
    import uuid

    signed(tadmin, api)
    response = put(api, str(uuid.uuid4()), CHANGES["result"])
    assert (response.status_code, code_of(response)) == (404, "work_order_not_found")


def test_order_status_beats_the_lock(api: TestClient, tadmin: Engine) -> None:
    wo, tech = signed(tadmin, api)
    as_user(api, tech)
    assert transition(api, wo, "submit").status_code == 200  # pending_approval y firmada
    response = put(api, wo, CHANGES["result"])
    assert (response.status_code, code_of(response)) == (409, "work_order_not_editable")


def test_order_status_beats_the_lock_with_invalid_item_code(
    api: TestClient, tadmin: Engine
) -> None:
    wo, _ = signed(tadmin, api)
    assert transition(api, wo, "submit").status_code == 200
    response = put(api, wo, {"answers": [answer("no_such_item")]})
    assert (response.status_code, code_of(response)) == (409, "work_order_not_editable")


@pytest.mark.parametrize(
    "answers",
    [[answer("no_such_item")], [answer("filters", "na")]],
    ids=["invalid_item_code", "na_not_allowed"],
)
def test_order_lock_beats_item_validation(
    api: TestClient, tadmin: Engine, answers: list[dict[str, Any]]
) -> None:
    wo, _ = signed(tadmin, api)
    before = state(tadmin, wo)
    assert_locked(put(api, wo, {"answers": answers}))
    assert state(tadmin, wo) == before


def test_order_unsigned_item_validation_is_still_422(api: TestClient, tadmin: Engine) -> None:
    wo, _ = ready(tadmin, api)
    response = put(api, wo, {"answers": [answer("no_such_item")]})
    assert (response.status_code, code_of(response)) == (422, "invalid_item_code")


# ---- 13. Aislamiento entre empresas


def test_company_b_cannot_touch_a_signed_checklist_of_company_a(
    api: TestClient, tadmin: Engine
) -> None:
    wo, tech = signed(tadmin, api)
    request_fix(api, tadmin, wo, tech, ["measurements", "observations"])
    before = state(tadmin, wo)
    for roles in (TECH, MANAGER, MANAGER_TECH):
        as_user(api, new_user(tadmin, roles, TENANT_B))
        for kind in CHANGES:
            response = put(api, wo, CHANGES[kind])
            assert (response.status_code, code_of(response)) == (404, "work_order_not_found"), roles
    assert state(tadmin, wo) == before
