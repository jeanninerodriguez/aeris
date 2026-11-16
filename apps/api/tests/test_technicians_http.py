"""GET /api/v1/technicians: permisos, aislamiento entre empresas, filtros y contrato."""

from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from tests.conftest import TENANT_A, TENANT_B
from tests.crud_helpers import sign_in
from tests.test_auth_http import error_of
from tests.wo_helpers import MANAGER, MANAGER_TECH, TECH, new_user

PATH = "/api/v1/technicians"


def rename(admin: Engine, user: dict[str, str], name: str) -> None:
    with admin.begin() as conn:
        conn.execute(
            text("UPDATE app_user SET name = :n WHERE id = :i"), {"n": name, "i": user["id"]}
        )


def listed(api: TestClient) -> list[dict[str, Any]]:
    response = api.get(PATH)
    assert response.status_code == 200
    items: list[dict[str, Any]] = response.json()
    return items


def test_requires_session(api: TestClient) -> None:
    response = api.get(PATH)
    assert response.status_code == 401
    assert error_of(response)["code"] == "unauthorized"


def test_technician_gets_403(api: TestClient, tadmin: Engine) -> None:
    sign_in(api, tadmin, TECH)
    response = api.get(PATH)
    assert response.status_code == 403
    assert error_of(response)["code"] == "forbidden"


def test_manager_and_admin_get_200(api: TestClient, tadmin: Engine) -> None:
    for roles in (MANAGER, "{admin}"):
        sign_in(api, tadmin, roles)
        assert api.get(PATH).status_code == 200


def test_only_technicians_are_listed(api: TestClient, tadmin: Engine) -> None:
    tech = new_user(tadmin, TECH)
    both = new_user(tadmin, MANAGER_TECH)
    manager = new_user(tadmin, MANAGER)
    admin = new_user(tadmin, "{admin}")
    sign_in(api, tadmin, MANAGER)
    ids = {item["id"] for item in listed(api)}
    assert {tech["id"], both["id"]} <= ids
    assert manager["id"] not in ids
    assert admin["id"] not in ids


def test_never_crosses_tenants(api: TestClient, tadmin: Engine) -> None:
    mine = new_user(tadmin, TECH, TENANT_A)
    other = new_user(tadmin, TECH, TENANT_B)
    sign_in(api, tadmin, MANAGER, TENANT_A)
    ids = {item["id"] for item in listed(api)}
    assert mine["id"] in ids
    assert other["id"] not in ids
    sign_in(api, tadmin, MANAGER, TENANT_B)
    ids = {item["id"] for item in listed(api)}
    assert other["id"] in ids
    assert mine["id"] not in ids


def test_inactive_technician_is_hidden(api: TestClient, tadmin: Engine) -> None:
    inactive = new_user(tadmin, TECH, active=False)
    active = new_user(tadmin, TECH)
    sign_in(api, tadmin, MANAGER)
    ids = {item["id"] for item in listed(api)}
    assert active["id"] in ids
    assert inactive["id"] not in ids


def test_items_only_have_id_and_name(api: TestClient, tadmin: Engine) -> None:
    tech = new_user(tadmin, TECH)
    sign_in(api, tadmin, MANAGER)
    response = api.get(PATH)
    items = response.json()
    assert items
    assert all(set(item) == {"id", "name"} for item in items)
    assert tech["email"] not in response.text


def test_ordered_by_name(api: TestClient, tadmin: Engine) -> None:
    for name in ("Zeta Ficticia", "Alfa Ficticia", "Mario Ficticio"):
        rename(tadmin, new_user(tadmin, TECH), name)
    sign_in(api, tadmin, MANAGER)
    names = [item["name"] for item in listed(api)]
    assert names == sorted(names)
    assert (
        names.index("Alfa Ficticia") < names.index("Mario Ficticio") < names.index("Zeta Ficticia")
    )


def test_openapi_documents_contract(api: TestClient) -> None:
    spec = api.get("/openapi.json").json()
    operation = spec["paths"][PATH]["get"]
    assert {"401", "403"} <= set(operation["responses"])
    schema = spec["components"]["schemas"]["TechnicianOut"]
    assert set(schema["properties"]) == {"id", "name"}


def test_ignores_tenant_id_in_query(api: TestClient, tadmin: Engine) -> None:
    mine = new_user(tadmin, TECH, TENANT_A)
    other = new_user(tadmin, TECH, TENANT_B)
    sign_in(api, tadmin, MANAGER, TENANT_A)
    response = api.get(PATH, params={"tenant_id": TENANT_B})
    assert response.status_code == 200
    ids = {item["id"] for item in response.json()}
    assert mine["id"] in ids
    assert other["id"] not in ids
