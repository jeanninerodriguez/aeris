"""Máquina de estados de la OT por HTTP: transiciones, roles, actor, auditoría y atomicidad.

Cubre el 100 % de las combinaciones estado x acción (válidas e inválidas) y el reparto de
permisos por rol. Las OT se insertan directamente en el estado de partida.
"""

import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, event, text
from sqlalchemy.orm import Session, sessionmaker

from tests.conftest import TENANT_A, TENANT_B
from tests.crud_helpers import post
from tests.test_auth_http import csrf, error_of, make_client
from tests.wo_helpers import (
    ADMIN,
    MANAGER,
    MANAGER_TECH,
    STATUSES,
    TECH,
    Site,
    action_body,
    as_user,
    audit_rows,
    create_body,
    insert_work_order,
    make_site,
    new_user,
    sign_pending_approval,
    sign_work_order,
    transition,
    work_order_row,
)

ACTIONS = ("assign", "start", "submit", "approve", "request-fix")
# (estado de partida, acción) -> estado de llegada. T3, T4, T5, T6, T9 y T10.
VALID = {
    ("pending", "assign"): "assigned",
    ("assigned", "assign"): "assigned",
    ("assigned", "start"): "in_progress",
    ("in_progress", "submit"): "pending_approval",
    ("pending_approval", "approve"): "completed",
    ("pending_approval", "request-fix"): "in_progress",
}
# Quién ejecuta cada acción en la matriz de estados.
ACTOR_OF = {
    "assign": MANAGER,
    "start": TECH,
    "submit": TECH,
    "approve": MANAGER,
    "request-fix": MANAGER,
}


def prepare(
    admin: Engine, status: str, kind: str, site: Site | None = None
) -> tuple[str, dict[str, str], dict[str, str]]:
    """OT en `status`; devuelve (id de la OT, usuario que actúa, técnico asignado).

    `kind`: roles del actor entre llaves de Postgres. El actor es el técnico asignado si es
    técnico y `assigned` está en `kind`; si no, el técnico asignado es otro usuario.
    """
    site = site or make_site(admin)
    roles, _, flag = kind.partition("|")
    actor = new_user(admin, roles)
    assigned = actor if flag == "assigned" else new_user(admin, TECH)
    wo = insert_work_order(admin, site, status=status, technician=assigned["id"])
    return wo, actor, assigned


@pytest.mark.parametrize("action", ACTIONS)
@pytest.mark.parametrize("status", STATUSES)
def test_every_state_and_action(
    api: TestClient,
    tadmin: Engine,
    tfactory: sessionmaker[Session],
    status: str,
    action: str,
) -> None:
    roles = ACTOR_OF[action]
    kind = f"{roles}|assigned" if roles == TECH else roles
    wo, actor, _ = prepare(tadmin, status, kind)
    target_tech = new_user(tadmin, TECH)
    if (status, action) == ("in_progress", "submit"):
        sign_work_order(tfactory, wo)  # submit exige la firma
    if (status, action) == ("pending_approval", "approve"):
        sign_pending_approval(tadmin, tfactory, wo)  # approve exige la firma, como submit
    as_user(api, actor)
    response = transition(api, wo, action, action_body(action, target_tech["id"]))
    row = work_order_row(tadmin, wo)
    expected = VALID.get((status, action))
    if expected is None:
        assert response.status_code == 409, response.text
        assert error_of(response) == {"code": "invalid_transition", "message": "invalid_transition"}
        assert row["status"] == status
        assert audit_rows(tadmin, wo) == []
    else:
        assert response.status_code == 200, response.text
        assert response.json()["status"] == expected
        assert row["status"] == expected
        assert len(audit_rows(tadmin, wo)) == 1


def test_all_combinations_are_covered() -> None:
    assert len(STATUSES) * len(ACTIONS) == 30
    assert len(VALID) == 6


# ---- Permisos por rol en cada acción

KINDS = {
    "anonymous": None,
    "tech_assigned": (TECH, "assigned"),
    "tech_other": (TECH, ""),
    "manager": (MANAGER, ""),
    "admin": (ADMIN, ""),
    "manager_tech_assigned": (MANAGER_TECH, "assigned"),
    "manager_tech_other": (MANAGER_TECH, ""),
}
START_SUBMIT = {
    "anonymous": 401,
    "tech_assigned": 200,
    "tech_other": 404,  # el técnico no ve OT que no son suyas
    "manager": 403,
    "admin": 403,
    "manager_tech_assigned": 200,
    "manager_tech_other": 403,  # la ve como gerente, pero no es el técnico asignado
}
EXPECTED = {
    "assign": {
        "anonymous": 401,
        "tech_assigned": 403,
        "tech_other": 403,
        "manager": 200,
        "admin": 200,
        "manager_tech_assigned": 200,
        "manager_tech_other": 200,
    },
    "start": START_SUBMIT,
    "submit": START_SUBMIT,
    "approve": {
        "anonymous": 401,
        "tech_assigned": 403,
        "tech_other": 403,
        "manager": 200,
        "admin": 200,
        "manager_tech_assigned": 403,  # nadie aprueba su propia OT
        "manager_tech_other": 200,
    },
    "request-fix": {
        "anonymous": 401,
        "tech_assigned": 403,
        "tech_other": 403,
        "manager": 200,
        "admin": 200,
        "manager_tech_assigned": 403,  # misma regla que approve
        "manager_tech_other": 200,
    },
}
SOURCE_OF = {
    "assign": "assigned",
    "start": "assigned",
    "submit": "in_progress",
    "approve": "pending_approval",
    "request-fix": "pending_approval",
}


@pytest.mark.parametrize("kind", list(KINDS))
@pytest.mark.parametrize("action", ACTIONS)
def test_role_matrix(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session], action: str, kind: str
) -> None:
    status = SOURCE_OF[action]
    spec = KINDS[kind]
    target_tech = new_user(tadmin, TECH)
    body = action_body(action, target_tech["id"])
    if spec is None:
        wo = insert_work_order(tadmin, make_site(tadmin), status=status)
        api.cookies.clear()
        assert transition(api, wo, action, body).status_code == 401
        return
    roles, flag = spec
    wo, actor, _ = prepare(tadmin, status, f"{roles}|{flag}")
    if action == "submit":
        sign_work_order(tfactory, wo)  # submit exige la firma
    if action == "approve":
        sign_pending_approval(tadmin, tfactory, wo)  # approve exige la firma, como submit
    as_user(api, actor)
    response = transition(api, wo, action, body)
    assert response.status_code == EXPECTED[action][kind], response.text
    if response.status_code == 200:
        assert response.json()["status"] == VALID[(status, action)]
    else:
        assert work_order_row(tadmin, wo)["status"] == status
        assert audit_rows(tadmin, wo) == []
        if response.status_code in (403, 404):
            assert error_of(response)["code"] in ("forbidden", "work_order_not_found")


def test_transition_requires_csrf(api: TestClient, tadmin: Engine) -> None:
    wo, actor, _ = prepare(tadmin, "pending_approval", MANAGER)
    as_user(api, actor)
    response = api.post(f"/api/v1/work-orders/{wo}/transitions/approve")
    assert response.status_code == 403
    assert error_of(response)["code"] == "csrf_failed"
    assert work_order_row(tadmin, wo)["status"] == "pending_approval"


def test_status_cannot_be_patched_and_unknown_action_is_404(
    api: TestClient, tadmin: Engine
) -> None:
    wo, actor, _ = prepare(tadmin, "pending_approval", ADMIN)
    as_user(api, actor)
    assert (
        api.patch(f"/api/v1/work-orders/{wo}", json={"status": "completed"}, headers=csrf(api))
    ).status_code == 405
    for action in ("cancel", "not-done", "reschedule", "complete", "APPROVE"):
        assert transition(api, wo, action, {}).status_code == 404
    assert work_order_row(tadmin, wo)["status"] == "pending_approval"


# ---- assign


def test_assign_sets_technician_date_and_timestamp(api: TestClient, tadmin: Engine) -> None:
    site = make_site(tadmin)
    wo = insert_work_order(tadmin, site)
    tech = new_user(tadmin, TECH)
    as_user(api, new_user(tadmin, MANAGER))
    response = transition(api, wo, "assign", action_body("assign", tech["id"]))
    assert response.status_code == 200
    data = response.json()
    assert data["assigned_technician_id"] == tech["id"]
    assert data["scheduled_date"] == "2026-12-01"
    assert data["assigned_at"] is not None
    row = work_order_row(tadmin, wo)
    assert row["scheduled_date"] == date(2026, 12, 1)
    assert row["started_at"] is None


def test_reassign_from_assigned_replaces_technician(api: TestClient, tadmin: Engine) -> None:
    wo, manager, first = prepare(tadmin, "assigned", MANAGER)
    second = new_user(tadmin, TECH)
    as_user(api, manager)
    assert transition(api, wo, "assign", action_body("assign", second["id"])).status_code == 200
    row = work_order_row(tadmin, wo)
    assert str(row["assigned_technician_id"]) == second["id"] != first["id"]
    delta = audit_rows(tadmin, wo)[0]["delta_payload"]
    assert delta["from_status"] == delta["to_status"] == "assigned"


def test_assign_technician_must_be_an_active_technician_of_the_company(
    api: TestClient, tadmin: Engine
) -> None:
    wo, manager, _ = prepare(tadmin, "pending", MANAGER)
    as_user(api, manager)
    cases = {
        "inactive": (new_user(tadmin, TECH, active=False)["id"], 422, "invalid_technician"),
        "manager_only": (new_user(tadmin, MANAGER)["id"], 422, "invalid_technician"),
        "admin_only": (new_user(tadmin, ADMIN)["id"], 422, "invalid_technician"),
        "other_tenant": (new_user(tadmin, TECH, TENANT_B)["id"], 404, "technician_not_found"),
        "missing": (str(uuid.uuid4()), 404, "technician_not_found"),
    }
    for name, (technician, status, code) in cases.items():
        response = transition(api, wo, "assign", action_body("assign", technician))
        assert response.status_code == status, name
        assert error_of(response)["code"] == code, name
        assert technician not in response.text, name
    assert work_order_row(tadmin, wo)["status"] == "pending"
    # Un gerente que también es técnico activo sí vale.
    both = new_user(tadmin, MANAGER_TECH)
    assert transition(api, wo, "assign", action_body("assign", both["id"])).status_code == 200


def test_assign_body_validation(api: TestClient, tadmin: Engine) -> None:
    wo, manager, _ = prepare(tadmin, "pending", MANAGER)
    tech = new_user(tadmin, TECH)["id"]
    as_user(api, manager)
    for body in (
        {},
        {"technician_id": tech},
        {"scheduled_date": "2026-12-01"},
        {"technician_id": "no-uuid", "scheduled_date": "2026-12-01"},
        {"technician_id": tech, "scheduled_date": "mañana"},
        {"technician_id": tech, "scheduled_date": "2026-12-01", "status": "completed"},
        {"technician_id": tech, "scheduled_date": "2026-12-01", "tenant_id": str(uuid.uuid4())},
    ):
        response = transition(api, wo, "assign", body)
        assert response.status_code == 422, body
        assert response.json()["error"]["code"] == "validation_error"
    assert work_order_row(tadmin, wo)["status"] == "pending"


def test_assign_never_reads_password_hash_or_credentials(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    wo, manager, _ = prepare(tadmin, "pending", MANAGER)
    tech = new_user(tadmin, TECH)
    statements: list[str] = []

    def spy(_c: Any, _cur: Any, statement: str, *_a: Any) -> None:
        statements.append(statement.lower())

    engine = tfactory.kw["bind"]
    as_user(api, manager)
    event.listen(engine, "before_cursor_execute", spy)
    try:
        assert transition(api, wo, "assign", action_body("assign", tech["id"])).status_code == 200
    finally:
        event.remove(engine, "before_cursor_execute", spy)
    assert statements
    assert not [s for s in statements if "password_hash" in s or "credential" in s]
    assert not [s for s in statements if "select" in s and "from app_user" in s and "*" in s]


# ---- start y submit


def test_start_and_submit_fix_timestamps(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    wo, tech, _ = prepare(tadmin, "assigned", f"{TECH}|assigned")
    as_user(api, tech)
    started = transition(api, wo, "start").json()
    assert (started["status"], started["started_at"]) == ("in_progress", started["started_at"])
    assert started["started_at"] is not None and started["submitted_at"] is None
    sign_work_order(tfactory, wo)
    submitted = transition(api, wo, "submit").json()
    assert submitted["status"] == "pending_approval"
    assert submitted["submitted_at"] is not None
    assert submitted["closed_at"] is None


def test_start_on_unassigned_work_order_is_404_for_a_technician(
    api: TestClient, tadmin: Engine
) -> None:
    wo = insert_work_order(tadmin, make_site(tadmin), status="assigned")
    as_user(api, new_user(tadmin, TECH))
    response = transition(api, wo, "start")
    assert response.status_code == 404
    assert error_of(response)["code"] == "work_order_not_found"


# ---- approve


def test_approve_self_approval_rules(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    site = make_site(tadmin)
    mixed = new_user(tadmin, MANAGER_TECH)
    wo = insert_work_order(tadmin, site, status="pending_approval", technician=mixed["id"])
    sign_pending_approval(tadmin, tfactory, wo)  # approve exige la firma, como submit
    # El gerente que es el técnico asignado no aprueba su propia OT.
    as_user(api, mixed)
    response = transition(api, wo, "approve")
    assert response.status_code == 403
    assert error_of(response)["code"] == "forbidden"
    assert work_order_row(tadmin, wo)["status"] == "pending_approval"
    assert audit_rows(tadmin, wo) == []
    # Un técnico puro tampoco.
    pure = new_user(tadmin, TECH)
    as_user(api, pure)
    assert transition(api, wo, "approve").status_code == 403
    # Otro gerente sí.
    as_user(api, new_user(tadmin, MANAGER))
    done = transition(api, wo, "approve")
    assert done.status_code == 200
    assert done.json()["status"] == "completed"
    assert done.json()["closed_at"] is not None
    assert work_order_row(tadmin, wo)["status"] == "completed"


def test_request_fix_rejects_the_assigned_technician(api: TestClient, tadmin: Engine) -> None:
    site = make_site(tadmin)
    mixed = new_user(tadmin, MANAGER_TECH)
    wo = insert_work_order(tadmin, site, status="pending_approval", technician=mixed["id"])
    body = action_body("request-fix")
    # El gerente que es el técnico asignado no pide la subsanación de su propia OT.
    as_user(api, mixed)
    response = transition(api, wo, "request-fix", body)
    assert response.status_code == 403
    assert error_of(response)["code"] == "forbidden"
    row = work_order_row(tadmin, wo)
    assert row["status"] == "pending_approval"
    assert row["unlocked_blocks"] == []
    assert audit_rows(tadmin, wo) == []
    # Un técnico puro tampoco.
    as_user(api, new_user(tadmin, TECH))
    assert transition(api, wo, "request-fix", body).status_code == 403
    # Otro gerente sí.
    as_user(api, new_user(tadmin, MANAGER))
    done = transition(api, wo, "request-fix", body)
    assert done.status_code == 200
    assert done.json()["status"] == "in_progress"


def test_submit_clears_unlocked_blocks_and_records_it_in_the_audit(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    site = make_site(tadmin)
    tech = new_user(tadmin, TECH)
    wo = insert_work_order(tadmin, site, status="pending_approval", technician=tech["id"])
    as_user(api, new_user(tadmin, MANAGER))
    body = {"reason": "Faltan datos.", "unlocked_blocks": ["photos", "measurements"]}
    assert transition(api, wo, "request-fix", body).status_code == 200
    assert sorted(work_order_row(tadmin, wo)["unlocked_blocks"]) == ["measurements", "photos"]
    sign_work_order(tfactory, wo)
    as_user(api, tech)
    response = transition(api, wo, "submit")
    assert response.status_code == 200, response.text
    assert response.json()["unlocked_blocks"] == []
    assert work_order_row(tadmin, wo)["unlocked_blocks"] == []
    change = audit_rows(tadmin, wo)[-1]["delta_payload"]["changed"]["unlocked_blocks"]
    assert sorted(change["from"]) == ["measurements", "photos"]
    assert change["to"] == []


def test_submit_without_unlocked_blocks_still_records_the_empty_change(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    wo, tech, _ = prepare(tadmin, "in_progress", f"{TECH}|assigned")
    sign_work_order(tfactory, wo)
    as_user(api, tech)
    assert transition(api, wo, "submit").status_code == 200
    change = audit_rows(tadmin, wo)[0]["delta_payload"]["changed"]["unlocked_blocks"]
    assert change == {"from": [], "to": []}


def test_approve_has_no_auto_approval_exception(api: TestClient, tadmin: Engine) -> None:
    with tadmin.begin() as conn:
        conn.execute(
            text("UPDATE tenant SET auto_approval_enabled = true WHERE id = :t"), {"t": TENANT_A}
        )
    try:
        mixed = new_user(tadmin, MANAGER_TECH)
        wo = insert_work_order(
            tadmin, make_site(tadmin), status="pending_approval", technician=mixed["id"]
        )
        as_user(api, mixed)
        assert transition(api, wo, "approve").status_code == 403
    finally:
        with tadmin.begin() as conn:
            conn.execute(
                text("UPDATE tenant SET auto_approval_enabled = false WHERE id = :t"),
                {"t": TENANT_A},
            )


# ---- request-fix


def test_request_fix_requires_reason_and_valid_blocks(api: TestClient, tadmin: Engine) -> None:
    wo, manager, _ = prepare(tadmin, "pending_approval", MANAGER)
    as_user(api, manager)
    for body in (
        None,
        {},
        {"reason": "Falta algo."},
        {"unlocked_blocks": ["photos"]},
        {"reason": "   ", "unlocked_blocks": ["photos"]},
        {"reason": "x" * 2001, "unlocked_blocks": ["photos"]},
        {"reason": "Falta algo.", "unlocked_blocks": []},
        {"reason": "Falta algo.", "unlocked_blocks": ["signature"]},
        {"reason": "Falta algo.", "unlocked_blocks": ["photos"], "status": "assigned"},
    ):
        response = transition(api, wo, "request-fix", body)
        assert response.status_code == 422, body
        assert "x" * 50 not in response.text
    assert work_order_row(tadmin, wo)["status"] == "pending_approval"


def test_request_fix_stores_blocks_and_reason_in_audit(api: TestClient, tadmin: Engine) -> None:
    wo, manager, _ = prepare(tadmin, "pending_approval", MANAGER)
    as_user(api, manager)
    body = {"reason": "Revisar lecturas.", "unlocked_blocks": ["measurements", "photos", "photos"]}
    response = transition(api, wo, "request-fix", body)
    assert response.status_code == 200, response.text
    assert sorted(response.json()["unlocked_blocks"]) == ["measurements", "photos"]
    assert sorted(work_order_row(tadmin, wo)["unlocked_blocks"]) == ["measurements", "photos"]
    delta = audit_rows(tadmin, wo)[0]["delta_payload"]
    assert delta["reason"] == "Revisar lecturas."
    assert (delta["from_status"], delta["to_status"]) == ("pending_approval", "in_progress")


def test_full_cycle_with_fix(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    site = make_site(tadmin)
    tech = new_user(tadmin, TECH)
    manager = new_user(tadmin, MANAGER)
    as_user(api, manager)
    created = post(
        api,
        "/api/v1/work-orders",
        create_body(site, type="corrective", equipment_ids=site.equipment[:1]),
    )
    assert created.status_code == 201, created.text
    wo = created.json()["id"]
    assert transition(api, wo, "assign", action_body("assign", tech["id"])).status_code == 200
    as_user(api, tech)
    assert transition(api, wo, "start").status_code == 200
    sign_work_order(tfactory, wo)
    assert transition(api, wo, "submit").status_code == 200
    as_user(api, manager)
    assert transition(api, wo, "request-fix", action_body("request-fix")).status_code == 200
    as_user(api, tech)
    assert transition(api, wo, "submit").status_code == 200
    as_user(api, manager)
    assert transition(api, wo, "approve").json()["status"] == "completed"
    # create + assign + start + submit + request-fix + submit + approve
    kinds = [r["action_type"] for r in audit_rows(tadmin, wo)]
    assert kinds == [
        "create",
        "transition.assign",
        "transition.start",
        "transition.submit",
        "transition.request-fix",
        "transition.submit",
        "transition.approve",
    ]


# ---- Auditoría


def test_one_audit_row_per_transition_with_actor_and_tenant(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    wo, manager, _ = prepare(tadmin, "pending_approval", MANAGER)
    sign_pending_approval(tadmin, tfactory, wo)  # approve exige la firma, como submit
    as_user(api, manager)
    assert transition(api, wo, "approve").status_code == 200
    rows = audit_rows(tadmin, wo)
    assert len(rows) == 1
    row = rows[0]
    assert str(row["user_id"]) == manager["id"]
    assert row["entity"] == "work_order"
    assert row["action_type"] == "transition.approve"
    assert row["delta_payload"]["from_status"] == "pending_approval"
    assert row["delta_payload"]["to_status"] == "completed"
    assert str(row["tenant_id"]) == manager["tenant"]


def test_failed_audit_rolls_back_the_transition(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    wo, manager, _ = prepare(tadmin, "pending_approval", MANAGER)
    sign_pending_approval(tadmin, tfactory, wo)  # approve exige la firma, como submit
    with tadmin.begin() as conn:
        conn.execute(
            text(
                "CREATE FUNCTION wo_test_audit_fail() RETURNS trigger LANGUAGE plpgsql AS "
                "$$ BEGIN RAISE EXCEPTION 'audit down'; END $$"
            )
        )
        conn.execute(
            text(
                "CREATE TRIGGER wo_test_audit_fail BEFORE INSERT ON audit_log FOR EACH ROW "
                f"WHEN (NEW.entity_id = '{wo}') EXECUTE FUNCTION wo_test_audit_fail()"
            )
        )
    try:
        as_user(api, manager)
        response = transition(api, wo, "approve")
    finally:
        with tadmin.begin() as conn:
            conn.execute(text("DROP TRIGGER wo_test_audit_fail ON audit_log"))
            conn.execute(text("DROP FUNCTION wo_test_audit_fail()"))
    assert response.status_code == 500
    assert error_of(response)["code"] == "internal_error"
    assert "audit down" not in response.text
    row = work_order_row(tadmin, wo)
    assert row["status"] == "pending_approval"
    assert row["closed_at"] is None
    assert audit_rows(tadmin, wo) == []


# ---- Concurrencia (SELECT ... FOR UPDATE)


def test_two_concurrent_approvals_apply_only_once(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    wo, first, _ = prepare(tadmin, "pending_approval", MANAGER)
    sign_pending_approval(tadmin, tfactory, wo)  # approve exige la firma, como submit
    second = new_user(tadmin, MANAGER)
    clients = [make_client(tfactory), make_client(tfactory)]
    for client, user in zip(clients, (first, second), strict=True):
        as_user(client, user)
    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda c: transition(c, wo, "approve").status_code, clients))
    finally:
        for client in clients:
            client.close()
    assert sorted(results) == [200, 409]
    assert len(audit_rows(tadmin, wo)) == 1
