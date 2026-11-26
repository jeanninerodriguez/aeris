"""POST/GET /api/v1/work-orders: permisos, creación, lectura, aislamiento y datos del técnico."""

import json
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, event, text
from sqlalchemy.orm import Session, sessionmaker

from tests.conftest import TENANT_A, TENANT_B
from tests.crud_helpers import insert_customer, insert_equipment, insert_installation, post
from tests.test_auth_http import error_of
from tests.wo_helpers import (
    ADMIN,
    MANAGER,
    MANAGER_TECH,
    PATH,
    TECH,
    Site,
    action_body,
    as_user,
    audit_rows,
    create_body,
    insert_work_order,
    make_site,
    new_user,
    transition,
)

LIST_KEYS = {
    "id", "installation_id", "type", "status", "assigned_technician_id", "scheduled_date",
    "involves_refrigerant", "has_checklist", "criticality", "reason", "description", "created_by",
    "assigned_at", "started_at", "submitted_at", "closed_at", "unlocked_blocks", "created_at",
    "updated_at",
}  # fmt: skip
DETAIL_KEYS = LIST_KEYS | {"customer_name", "installation", "equipment", "has_report"}
INSTALLATION_KEYS = {"id", "name", "address_line", "postal_code", "city"}
EQUIPMENT_KEYS = {"id", "typology", "brand", "model", "location"}
ITEM_KEYS = LIST_KEYS | {"customer_name", "installation_name", "installation_city", "equipment"}


# ---- Permisos


def test_endpoints_require_a_session(api: TestClient, tadmin: Engine) -> None:
    wo = insert_work_order(tadmin, make_site(tadmin))
    assert api.get(PATH).status_code == 401
    assert api.get(f"{PATH}/{wo}").status_code == 401
    assert api.post(PATH, json={}).status_code == 401
    for action in ("assign", "start", "submit", "approve", "request-fix"):
        assert api.post(f"{PATH}/{wo}/transitions/{action}").status_code == 401


def test_create_permissions(api: TestClient, tadmin: Engine) -> None:
    site = make_site(tadmin)
    body = create_body(site)
    as_user(api, new_user(tadmin, TECH))
    denied = post(api, PATH, body)
    assert denied.status_code == 403
    assert error_of(denied)["code"] == "forbidden"
    as_user(api, new_user(tadmin, MANAGER))
    no_csrf = api.post(PATH, json=body)
    assert (no_csrf.status_code, error_of(no_csrf)["code"]) == (403, "csrf_failed")
    for roles in (ADMIN, MANAGER, MANAGER_TECH):
        as_user(api, new_user(tadmin, roles))
        assert post(api, PATH, body).status_code == 201, roles


@pytest.mark.parametrize("roles", [ADMIN, MANAGER, MANAGER_TECH, TECH])
def test_every_role_can_list_and_read(api: TestClient, tadmin: Engine, roles: str) -> None:
    user = new_user(tadmin, roles)
    wo = insert_work_order(tadmin, make_site(tadmin), technician=user["id"])
    as_user(api, user)
    assert api.get(PATH).status_code == 200
    assert api.get(f"{PATH}/{wo}").status_code == 200


# ---- Creación


def test_create_returns_a_pending_work_order(api: TestClient, tadmin: Engine) -> None:
    site = make_site(tadmin)
    manager = new_user(tadmin, MANAGER)
    as_user(api, manager)
    response = post(
        api,
        PATH,
        create_body(
            site,
            type="corrective",
            involves_refrigerant=True,
            has_checklist=False,
            criticality="high",
            reason="  No enfría ",
            description="Detalle",
        ),
    )
    assert response.status_code == 201, response.text
    data = response.json()
    assert set(data) == DETAIL_KEYS
    assert data["status"] == "pending"
    assert data["type"] == "corrective"
    assert data["created_by"] == manager["id"]
    assert data["assigned_technician_id"] is None
    assert data["reason"] == "No enfría"
    assert (data["involves_refrigerant"], data["has_checklist"]) == (True, False)
    assert data["criticality"] == "high"
    assert data["unlocked_blocks"] == []
    assert [e["id"] for e in data["equipment"]] == site.equipment
    assert api.get(f"{PATH}/{data['id']}").json() == data
    # El tenant sale de la sesión.
    with tadmin.connect() as conn:
        tenant = conn.execute(
            text("SELECT tenant_id FROM work_order WHERE id = :i"), {"i": data["id"]}
        ).scalar_one()
        positions = (
            conn.execute(
                text(
                    "SELECT position FROM wo_equipment WHERE work_order_id = :i ORDER BY position"
                ),
                {"i": data["id"]},
            )
            .scalars()
            .all()
        )
    assert str(tenant) == TENANT_A
    assert list(positions) == [1, 2]


def test_create_writes_one_audit_row(api: TestClient, tadmin: Engine) -> None:
    site = make_site(tadmin)
    manager = new_user(tadmin, MANAGER)
    as_user(api, manager)
    wo = post(api, PATH, create_body(site)).json()["id"]
    rows = audit_rows(tadmin, wo)
    assert len(rows) == 1
    assert rows[0]["action_type"] == "create"
    assert str(rows[0]["user_id"]) == manager["id"]
    assert str(rows[0]["tenant_id"]) == TENANT_A
    assert rows[0]["delta_payload"]["installation_id"] == site.installation
    assert rows[0]["delta_payload"]["to_status"] == "pending"


def test_client_cannot_set_server_fields(api: TestClient, tadmin: Engine) -> None:
    site = make_site(tadmin)
    as_user(api, new_user(tadmin, MANAGER))
    for extra in (
        {"tenant_id": TENANT_B},
        {"status": "completed"},
        {"created_by": str(uuid.uuid4())},
        {"assigned_technician_id": str(uuid.uuid4())},
        {"id": str(uuid.uuid4())},
    ):
        assert post(api, PATH, create_body(site, **extra)).status_code == 422, extra
    response = post(
        api, f"{PATH}?tenant_id={TENANT_B}", create_body(site), headers={"X-Tenant-Id": TENANT_B}
    )
    assert response.status_code == 201
    assert response.json()["status"] == "pending"


def test_create_checks_installation_and_equipment(api: TestClient, tadmin: Engine) -> None:
    site = make_site(tadmin)
    other_site = make_site(tadmin)  # otra instalación de la misma empresa
    foreign = make_site(tadmin, TENANT_B)
    as_user(api, new_user(tadmin, MANAGER))
    for installation in (foreign.installation, str(uuid.uuid4())):
        r = post(api, PATH, create_body(site, installation_id=installation))
        assert (r.status_code, error_of(r)["code"]) == (404, "installation_not_found")
        assert installation not in r.text
    for ids in (
        [other_site.equipment[0]],  # de otra instalación
        [site.equipment[0], other_site.equipment[0]],  # mezcla
        [foreign.equipment[0]],  # de otra empresa
        [site.equipment[0], str(uuid.uuid4())],  # inexistente
    ):
        r = post(api, PATH, create_body(site, equipment_ids=ids))
        assert (r.status_code, error_of(r)["code"]) == (404, "equipment_not_found"), ids
    with tadmin.connect() as conn:
        count = conn.execute(
            text("SELECT count(*) FROM work_order WHERE installation_id = :i"),
            {"i": site.installation},
        ).scalar_one()
    assert count == 0


def test_create_validation(api: TestClient, tadmin: Engine) -> None:
    site = make_site(tadmin)
    as_user(api, new_user(tadmin, MANAGER))
    e0 = site.equipment[0]
    invalid: list[dict[str, Any]] = [
        {"equipment_ids": []},
        {"equipment_ids": [e0, e0]},
        {"equipment_ids": ["no-uuid"]},
        {"equipment_ids": [str(uuid.uuid4()) for _ in range(51)]},
        {"type": "annual"},
        {"criticality": "critical"},
        {"involves_refrigerant": "yes"},
        {"has_checklist": 1},
        {"reason": "x" * 2001},
        {"description": "x" * 5001},
        {"reason": "con\x00nul"},
    ]
    for changes in invalid:
        r = post(api, PATH, create_body(site, **changes))
        assert r.status_code == 422, changes
        assert "xxxxxxxxxx" not in r.text
    for missing in (
        "installation_id",
        "type",
        "equipment_ids",
        "involves_refrigerant",
        "has_checklist",
    ):
        body = create_body(site)
        del body[missing]
        assert post(api, PATH, body).status_code == 422, missing
    for type_ in ("preventive", "corrective", "installation"):
        assert post(api, PATH, create_body(site, type=type_)).status_code == 201
    for crit in (None, "low", "medium", "high"):
        assert post(api, PATH, create_body(site, criticality=crit)).status_code == 201
    ok = post(api, PATH, create_body(site, reason="x" * 2000, description="y" * 5000))
    assert ok.status_code == 201


# ---- Lectura: listado y detalle


def test_manager_lists_every_work_order_of_the_company_only(
    api: TestClient, tadmin: Engine
) -> None:
    mine = insert_work_order(tadmin, make_site(tadmin))
    other = insert_work_order(tadmin, make_site(tadmin, TENANT_B), type="corrective")
    as_user(api, new_user(tadmin, MANAGER))
    page = api.get(PATH, params={"limit": 100}).json()
    ids = {i["id"] for i in page["items"]}
    assert mine in ids and other not in ids
    assert set(page) == {"items", "total", "limit", "offset"}
    assert all(set(i) == ITEM_KEYS for i in page["items"])


def test_technician_lists_only_their_own(api: TestClient, tadmin: Engine) -> None:
    site = make_site(tadmin)
    tech = new_user(tadmin, TECH)
    mine = {
        insert_work_order(tadmin, site, status="assigned", technician=tech["id"]) for _ in range(3)
    }
    insert_work_order(tadmin, site)  # sin asignar
    insert_work_order(tadmin, site, technician=new_user(tadmin, TECH)["id"])  # de otro
    as_user(api, tech)
    page = api.get(PATH).json()
    assert {i["id"] for i in page["items"]} == mine
    assert page["total"] == 3
    # Un gerente que también es técnico ve todas, no solo las suyas.
    as_user(api, new_user(tadmin, MANAGER_TECH))
    assert api.get(PATH, params={"limit": 100}).json()["total"] >= 5


def test_pagination_order_and_filter(api: TestClient, tadmin: Engine) -> None:
    site = make_site(tadmin)
    tech = new_user(tadmin, TECH)
    base = datetime.now(UTC)
    ids = [
        insert_work_order(
            tadmin,
            site,
            status="assigned" if n % 2 else "in_progress",
            technician=tech["id"],
            created_at=base - timedelta(minutes=n),
        )
        for n in range(5)
    ]
    as_user(api, tech)
    page = api.get(PATH).json()
    assert (page["limit"], page["offset"], page["total"]) == (50, 0, 5)
    assert [i["id"] for i in page["items"]] == ids  # más recientes primero
    second = api.get(PATH, params={"limit": 2, "offset": 2}).json()
    assert [i["id"] for i in second["items"]] == ids[2:4]
    assert second["total"] == 5
    assert api.get(PATH, params={"offset": 99}).json()["items"] == []
    assigned = api.get(PATH, params={"status": "assigned"}).json()
    assert {i["id"] for i in assigned["items"]} == {ids[1], ids[3]}
    assert assigned["total"] == 2
    for params in (
        {"limit": 0},
        {"limit": 101},
        {"offset": -1},
        {"status": "done"},
        {"limit": "x"},
    ):
        r = api.get(PATH, params=params)
        assert r.status_code == 422, params
        assert r.json()["error"]["code"] == "validation_error"


def test_get_work_order_visibility(api: TestClient, tadmin: Engine) -> None:
    site = make_site(tadmin)
    tech = new_user(tadmin, TECH)
    mine = insert_work_order(tadmin, site, status="assigned", technician=tech["id"])
    theirs = insert_work_order(tadmin, site, technician=new_user(tadmin, TECH)["id"])
    unassigned = insert_work_order(tadmin, site)
    as_user(api, tech)
    assert api.get(f"{PATH}/{mine}").status_code == 200
    for wo in (theirs, unassigned, str(uuid.uuid4())):
        r = api.get(f"{PATH}/{wo}")
        assert r.status_code == 404
        assert error_of(r) == {"code": "work_order_not_found", "message": "work_order_not_found"}
    for roles in (MANAGER, ADMIN, MANAGER_TECH):
        as_user(api, new_user(tadmin, roles))
        assert api.get(f"{PATH}/{theirs}").status_code == 200
        assert api.get(f"{PATH}/{unassigned}").status_code == 200
    r = api.get(f"{PATH}/not-a-uuid")
    assert r.status_code == 422


# ---- Lo que ve el técnico


def test_technician_detail_has_exactly_the_allowed_fields(api: TestClient, tadmin: Engine) -> None:
    tenant = TENANT_A
    customer = insert_customer(tadmin, tenant, name="Cliente Visible", tax_id="TAXSECRET99")
    installation = insert_installation(tadmin, tenant, customer, name="Sede Visible")
    with tadmin.begin() as conn:
        conn.execute(
            text(
                "UPDATE customer SET contact_name = 'CONTACTOSECRETO', "
                "contact_phone = '600SECRET11', contact_email = 'secret@contacto.test' "
                "WHERE id = :c"
            ),
            {"c": customer},
        )
        conn.execute(
            text(
                "UPDATE installation SET access_notes = 'ACCESOSECRETO', "
                "contact_name = 'INSTCONTACTO', contact_phone = '611INSTSEC', "
                "contract_text = 'CONTRATOSECRETO', postal_code = '28001', city = 'Madrid' "
                "WHERE id = :i"
            ),
            {"i": installation},
        )
    equipment = insert_equipment(tadmin, tenant, installation, "Daikin", "FTXM")
    with tadmin.begin() as conn:
        conn.execute(
            text(
                "UPDATE equipment SET serial_number = 'SERIALSECRETO77', location = 'Azotea' "
                "WHERE id = :e"
            ),
            {"e": equipment},
        )
    site = Site(tenant, customer, installation, [equipment], make_site(tadmin).manager)
    tech = new_user(tadmin, TECH)
    wo = insert_work_order(tadmin, site, status="assigned", technician=tech["id"])
    as_user(api, tech)
    response = api.get(f"{PATH}/{wo}")
    assert response.status_code == 200
    data = response.json()
    assert set(data) == DETAIL_KEYS
    assert data["customer_name"] == "Cliente Visible"
    assert set(data["installation"]) == INSTALLATION_KEYS
    assert data["installation"]["name"] == "Sede Visible"
    assert data["installation"]["address_line"] == "Calle Falsa 1"
    assert data["installation"]["postal_code"] == "28001"
    assert data["installation"]["city"] == "Madrid"
    assert len(data["equipment"]) == 1
    assert set(data["equipment"][0]) == EQUIPMENT_KEYS
    assert data["equipment"][0] == {
        "id": equipment,
        "typology": "ducted",
        "brand": "Daikin",
        "model": "FTXM",
        "location": "Azotea",
    }
    raw = json.dumps(data) + response.text
    for secret in (
        "TAXSECRET99", "CONTACTOSECRETO", "600SECRET11", "secret@contacto.test", "ACCESOSECRETO",
        "INSTCONTACTO", "611INSTSEC", "CONTRATOSECRETO", "SERIALSECRETO77",
        "tax_id", "contact_", "access_notes", "serial_number", "password",
    ):  # fmt: skip
        assert secret not in raw, secret
    # La lista lleva solo los campos reducidos de cliente, instalación y equipos.
    listing = api.get(PATH)
    assert all(set(i) == ITEM_KEYS for i in listing.json()["items"])
    assert "TAXSECRET99" not in listing.text


def test_technician_has_no_other_way_to_read_customers_or_equipment(
    api: TestClient, tadmin: Engine
) -> None:
    site = make_site(tadmin)
    tech = new_user(tadmin, TECH)
    insert_work_order(tadmin, site, status="assigned", technician=tech["id"])
    as_user(api, tech)
    for path in ("customers", "installations", "equipment"):
        assert api.get(f"/api/v1/{path}").status_code == 403
    assert api.get(f"/api/v1/equipment/{site.equipment[0]}").status_code == 403


# ---- Aislamiento entre empresas (cada endpoint)


def test_tenant_isolation_on_every_endpoint(api: TestClient, tadmin: Engine) -> None:
    site_a = make_site(tadmin, TENANT_A)
    tech_a = new_user(tadmin, TECH, TENANT_A)
    in_states = {
        "assign": insert_work_order(tadmin, site_a, status="assigned", technician=tech_a["id"]),
        "start": insert_work_order(tadmin, site_a, status="assigned", technician=tech_a["id"]),
        "submit": insert_work_order(tadmin, site_a, status="in_progress", technician=tech_a["id"]),
        "approve": insert_work_order(tadmin, site_a, status="pending_approval"),
        "request-fix": insert_work_order(tadmin, site_a, status="pending_approval"),
    }
    site_b = make_site(tadmin, TENANT_B)
    tech_b = new_user(tadmin, TECH, TENANT_B)
    # Gerente de B (también técnico, para poder probar start y submit).
    as_user(api, new_user(tadmin, MANAGER_TECH, TENANT_B))
    own_b = insert_work_order(tadmin, site_b)
    assert api.get(f"{PATH}/{own_b}").status_code == 200
    listed = {i["id"] for i in api.get(PATH, params={"limit": 100}).json()["items"]}
    assert listed.isdisjoint(in_states.values())
    for action, wo in in_states.items():
        assert api.get(f"{PATH}/{wo}").status_code == 404
        # Con un técnico de B (y de A) como destino, la OT de A sigue siendo invisible.
        body = action_body(action, tech_b["id"])
        r = transition(api, wo, action, body)
        assert r.status_code == 404, action
        assert error_of(r)["code"] == "work_order_not_found"
    # Crear en B con la instalación o los equipos de A: no existen para B.
    r = post(api, PATH, create_body(site_a))
    assert (r.status_code, error_of(r)["code"]) == (404, "installation_not_found")
    r = post(api, PATH, create_body(site_b, equipment_ids=site_a.equipment))
    assert (r.status_code, error_of(r)["code"]) == (404, "equipment_not_found")
    # Asignar una OT de B a un técnico de A: el técnico no existe para B.
    r = transition(api, own_b, "assign", action_body("assign", tech_a["id"]))
    assert (r.status_code, error_of(r)["code"]) == (404, "technician_not_found")
    # Nada de A cambió y no hay auditoría de B sobre OT de A.
    for wo in in_states.values():
        assert audit_rows(tadmin, wo) == []
    # El técnico de B (solo técnico) tampoco ve las de A.
    as_user(api, tech_b)
    assert api.get(PATH).json()["total"] == 0
    for wo in in_states.values():
        assert api.get(f"{PATH}/{wo}").status_code == 404


# ---- Contrato


def test_openapi_documents_work_orders_and_has_no_status_patch(api: TestClient) -> None:
    spec = api.get("/openapi.json").json()
    paths = spec["paths"]
    assert set(paths[PATH]) == {"get", "post"}
    assert set(paths[f"{PATH}/{{work_order_id}}"]) == {"get"}
    for action in ("assign", "start", "submit", "approve", "request-fix"):
        op = paths[f"{PATH}/{{work_order_id}}/transitions/{action}"]
        assert set(op) == {"post"}
        assert "work_orders" in op["post"]["tags"]
        responses = op["post"]["responses"]
        assert {"401", "403", "404", "409"} <= set(responses)
    schema = paths[PATH]["get"]["responses"]["200"]["content"]["application/json"]["schema"]
    assert schema["$ref"].endswith("WorkOrderPage")
    schemas = spec["components"]["schemas"]
    assert schemas["WorkOrderPage"]["properties"]["items"]["items"]["$ref"].endswith(
        "WorkOrderListItem"
    )
    item = schemas["WorkOrderListItem"]
    assert {"customer_name", "installation_name", "installation_city", "equipment"} <= set(
        item["properties"]
    )
    assert set(item["properties"]) == ITEM_KEYS


def test_error_format_is_coherent(api: TestClient, tadmin: Engine) -> None:
    wo = insert_work_order(tadmin, make_site(tadmin), status="completed")
    as_user(api, new_user(tadmin, MANAGER))
    r = transition(api, wo, "approve")
    body = r.json()
    assert set(body) == {"error"}
    assert set(body["error"]) == {"code", "message", "request_id"}
    assert body["error"]["code"] == "invalid_transition"
    assert "Traceback" not in r.text and "SELECT" not in r.text


# ---- Lista enriquecida para el móvil del técnico


def make_secret_site(admin: Engine, tenant: str = TENANT_A, city: str | None = "Madrid") -> Site:
    """Cliente, instalación y 3 equipos con datos que nunca deben salir en la lista."""
    customer = insert_customer(
        admin, tenant, name="Cliente Lista", tax_id=f"TAXSECRET99-{uuid.uuid4().hex[:8]}"
    )
    installation = insert_installation(admin, tenant, customer, name="Sede Lista")
    with admin.begin() as conn:
        conn.execute(
            text(
                "UPDATE customer SET contact_name = 'CONTACTOSECRETO', "
                "contact_phone = '600SECRET11', contact_email = 'secret@contacto.test' "
                "WHERE id = :c"
            ),
            {"c": customer},
        )
        conn.execute(
            text(
                "UPDATE installation SET access_notes = 'ACCESOSECRETO', "
                "contact_name = 'INSTCONTACTO', contact_phone = '611INSTSEC', "
                "contract_text = 'CONTRATOSECRETO', postal_code = '28001', city = :city "
                "WHERE id = :i"
            ),
            {"i": installation, "city": city},
        )
    equipment = [
        insert_equipment(admin, tenant, installation, f"Marca{n}", f"Modelo{n}") for n in range(3)
    ]
    with admin.begin() as conn:
        conn.execute(
            text(
                "UPDATE equipment SET serial_number = 'SERIALSECRETO77', location = 'Azotea' "
                "WHERE installation_id = :i"
            ),
            {"i": installation},
        )
    return Site(tenant, customer, installation, equipment, make_user_id(admin, tenant))


def make_user_id(admin: Engine, tenant: str) -> str:
    return new_user(admin, MANAGER, tenant)["id"]


def test_list_item_has_exactly_the_allowed_fields(api: TestClient, tadmin: Engine) -> None:
    site = make_secret_site(tadmin)
    tech = new_user(tadmin, TECH)
    insert_work_order(tadmin, site, status="assigned", technician=tech["id"])
    as_user(api, tech)
    response = api.get(PATH)
    assert response.status_code == 200
    items = response.json()["items"]
    assert len(items) == 1
    assert set(items[0]) == ITEM_KEYS
    assert all(set(e) == EQUIPMENT_KEYS for e in items[0]["equipment"])


def test_list_has_no_forbidden_data(api: TestClient, tadmin: Engine) -> None:
    site = make_secret_site(tadmin)
    tech = new_user(tadmin, TECH)
    insert_work_order(tadmin, site, status="assigned", technician=tech["id"])
    for user in (tech, new_user(tadmin, MANAGER)):
        as_user(api, user)
        response = api.get(PATH)
        assert response.status_code == 200
        assert "Cliente Lista" in response.text
        for secret in (
            "TAXSECRET99", "CONTACTOSECRETO", "600SECRET11", "secret@contacto.test",
            "ACCESOSECRETO", "INSTCONTACTO", "611INSTSEC", "CONTRATOSECRETO", "SERIALSECRETO77",
            "tax_id", "contact_", "access_notes", "serial_number",
        ):  # fmt: skip
            assert secret not in response.text, secret


@pytest.mark.parametrize("city", ["Madrid", None])
def test_list_item_values(api: TestClient, tadmin: Engine, city: str | None) -> None:
    site = make_secret_site(tadmin, city=city)
    tech = new_user(tadmin, TECH)
    wo = insert_work_order(tadmin, site, status="assigned", technician=tech["id"])
    as_user(api, tech)
    (item,) = api.get(PATH).json()["items"]
    assert item["id"] == wo
    assert item["customer_name"] == "Cliente Lista"
    assert item["installation_name"] == "Sede Lista"
    assert item["installation_city"] == city
    assert item["equipment"][0] == {
        "id": site.equipment[0],
        "typology": "ducted",
        "brand": "Marca0",
        "model": "Modelo0",
        "location": "Azotea",
    }


def test_list_equipment_in_position_order_without_mixing(api: TestClient, tadmin: Engine) -> None:
    site = make_site(tadmin, equipment_count=3)
    other = make_site(tadmin, equipment_count=2)
    tech = new_user(tadmin, TECH)
    reversed_ids = list(reversed(site.equipment))
    three = insert_work_order(
        tadmin, site, status="assigned", technician=tech["id"], equipment=reversed_ids
    )
    two = insert_work_order(tadmin, other, status="assigned", technician=tech["id"])
    one = insert_work_order(
        tadmin, site, status="assigned", technician=tech["id"], equipment=[site.equipment[1]]
    )
    as_user(api, tech)
    items = {i["id"]: i for i in api.get(PATH).json()["items"]}
    assert [e["id"] for e in items[three]["equipment"]] == reversed_ids
    assert [e["id"] for e in items[two]["equipment"]] == other.equipment
    assert [e["id"] for e in items[one]["equipment"]] == [site.equipment[1]]


def test_list_has_no_duplicates_with_multi_equipment(api: TestClient, tadmin: Engine) -> None:
    tech = new_user(tadmin, TECH)
    base = datetime.now(UTC)
    ids = [
        insert_work_order(
            tadmin,
            make_site(tadmin, equipment_count=3),
            status="assigned",
            technician=tech["id"],
            created_at=base - timedelta(minutes=n),
        )
        for n in range(4)
    ]
    as_user(api, tech)
    page = api.get(PATH).json()
    assert page["total"] == 4
    assert [i["id"] for i in page["items"]] == ids
    assert all(len(i["equipment"]) == 3 for i in page["items"])
    page = api.get(PATH, params={"limit": 2, "offset": 1}).json()
    assert (page["total"], page["limit"], page["offset"]) == (4, 2, 1)
    assert [i["id"] for i in page["items"]] == ids[1:3]


def test_list_sql_statement_count_is_constant(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    engine = tfactory.kw["bind"]
    tech = new_user(tadmin, TECH)
    base = datetime.now(UTC)

    def add(count: int) -> None:
        for n in range(count):
            insert_work_order(
                tadmin,
                make_site(tadmin, equipment_count=3),
                status="assigned",
                technician=tech["id"],
                created_at=base - timedelta(minutes=n),
            )

    def count_statements() -> tuple[int, int]:
        statements: list[str] = []

        def listener(conn: Any, cursor: Any, statement: str, *args: Any) -> None:
            statements.append(statement)

        as_user(api, tech)
        event.listen(engine, "before_cursor_execute", listener)
        try:
            response = api.get(PATH, params={"limit": 100})
        finally:
            event.remove(engine, "before_cursor_execute", listener)
        assert response.status_code == 200
        return len(statements), len(response.json()["items"])

    add(1)
    one_statements, one_items = count_statements()
    add(9)
    ten_statements, ten_items = count_statements()
    assert (one_items, ten_items) == (1, 10)
    assert one_statements == ten_statements


def test_technician_and_manager_visibility_on_enriched_list(
    api: TestClient, tadmin: Engine
) -> None:
    site = make_site(tadmin)
    tech = new_user(tadmin, TECH)
    base = datetime.now(UTC)
    mine = [
        insert_work_order(
            tadmin,
            site,
            status="assigned" if n % 2 else "in_progress",
            technician=tech["id"],
            created_at=base - timedelta(minutes=n),
        )
        for n in range(4)
    ]
    others = insert_work_order(tadmin, site, technician=new_user(tadmin, TECH)["id"])
    as_user(api, tech)
    page = api.get(PATH).json()
    assert [i["id"] for i in page["items"]] == mine
    assert all(set(i) == ITEM_KEYS and len(i["equipment"]) == 2 for i in page["items"])
    assigned = api.get(PATH, params={"status": "assigned"}).json()
    assert {i["id"] for i in assigned["items"]} == {mine[1], mine[3]}
    assert assigned["total"] == 2
    second = api.get(PATH, params={"limit": 2, "offset": 2}).json()
    assert [i["id"] for i in second["items"]] == mine[2:4]
    as_user(api, new_user(tadmin, MANAGER))
    listed = {i["id"]: i for i in api.get(PATH, params={"limit": 100}).json()["items"]}
    assert set(mine) | {others} <= set(listed)
    assert all(set(i) == ITEM_KEYS for i in listed.values())


def test_enriched_list_tenant_isolation(api: TestClient, tadmin: Engine) -> None:
    site_a = make_secret_site(tadmin, TENANT_A)
    site_b = make_site(tadmin, TENANT_B)
    with tadmin.begin() as conn:
        conn.execute(
            text("UPDATE customer SET name = 'ClienteDeB' WHERE id = :c"), {"c": site_b.customer}
        )
        conn.execute(
            text("UPDATE installation SET name = 'SedeDeB' WHERE id = :i"),
            {"i": site_b.installation},
        )
    tech_a = new_user(tadmin, TECH, TENANT_A)
    tech_b = new_user(tadmin, TECH, TENANT_B)
    wo_a = insert_work_order(tadmin, site_a, status="assigned", technician=tech_a["id"])
    wo_b = insert_work_order(tadmin, site_b, status="assigned", technician=tech_b["id"])
    for user, own, foreign, foreign_site, foreign_text in (
        (tech_a, wo_a, wo_b, site_b, "ClienteDeB"),
        (new_user(tadmin, MANAGER, TENANT_A), wo_a, wo_b, site_b, "ClienteDeB"),
        (tech_b, wo_b, wo_a, site_a, "Cliente Lista"),
        (new_user(tadmin, MANAGER, TENANT_B), wo_b, wo_a, site_a, "Cliente Lista"),
    ):
        as_user(api, user)
        response = api.get(PATH, params={"limit": 100})
        ids = {i["id"] for i in response.json()["items"]}
        assert own in ids and foreign not in ids
        assert foreign_text not in response.text
        for foreign_id in (
            foreign_site.customer,
            foreign_site.installation,
            *foreign_site.equipment,
        ):
            assert foreign_id not in response.text


def test_technician_without_work_orders_gets_an_empty_list(api: TestClient, tadmin: Engine) -> None:
    insert_work_order(tadmin, make_site(tadmin), status="assigned", technician=None)
    as_user(api, new_user(tadmin, TECH))
    response = api.get(PATH)
    assert response.status_code == 200
    assert response.json() == {"items": [], "total": 0, "limit": 50, "offset": 0}


def test_list_work_order_without_equipment_rows(api: TestClient, tadmin: Engine) -> None:
    site = make_site(tadmin)
    tech = new_user(tadmin, TECH)
    wo = insert_work_order(tadmin, site, status="assigned", technician=tech["id"])
    with tadmin.begin() as conn:
        conn.execute(text("DELETE FROM wo_equipment WHERE work_order_id = :w"), {"w": wo})
    as_user(api, tech)
    (item,) = api.get(PATH).json()["items"]
    assert item["id"] == wo
    assert item["equipment"] == []
