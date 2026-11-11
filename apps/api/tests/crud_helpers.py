"""Utilidades de los tests HTTP de customers, installations y equipment (solo funciones)."""

import uuid
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from tests.conftest import TENANT_A, TENANT_B
from tests.test_auth_http import csrf, login, make_user

__all__ = [
    "TENANT_A",
    "TENANT_B",
    "insert_customer",
    "insert_equipment",
    "insert_installation",
    "permission_matrix",
    "post",
    "sign_in",
    "tenant_of",
]  # fmt: skip


def sign_in(
    api: TestClient, admin: Engine, roles: str = "{manager}", tenant: str = TENANT_A
) -> dict[str, str]:
    user = make_user(admin, tenant, roles=roles)
    assert login(api, user["email"]).status_code == 200
    return user


def insert_customer(
    admin: Engine,
    tenant: str = TENANT_A,
    name: str = "Cliente Ficticio",
    tax_id: str | None = None,
    kind: str = "individual",
) -> str:
    new_id = str(uuid.uuid4())
    with admin.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO customer (id, tenant_id, type, name, tax_id, report_language) "
                "VALUES (:i, :t, :k, :n, :x, 'es')"
            ),
            {"i": new_id, "t": tenant, "k": kind, "n": name, "x": tax_id},
        )
    return new_id


def insert_installation(
    admin: Engine, tenant: str, customer_id: str, name: str = "Instalación Ficticia"
) -> str:
    new_id = str(uuid.uuid4())
    with admin.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO installation (id, tenant_id, customer_id, name, address_line, "
                "building_use) VALUES (:i, :t, :c, :n, 'Calle Falsa 1', 'commercial')"
            ),
            {"i": new_id, "t": tenant, "c": customer_id, "n": name},
        )
    return new_id


def insert_equipment(
    admin: Engine,
    tenant: str,
    installation_id: str,
    brand: str | None = "Marca",
    model: str | None = "Modelo",
) -> str:
    new_id = str(uuid.uuid4())
    with admin.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO equipment (id, tenant_id, installation_id, typology, brand, model) "
                "VALUES (:i, :t, :n, 'ducted', :b, :m)"
            ),
            {"i": new_id, "t": tenant, "n": installation_id, "b": brand, "m": model},
        )
    return new_id


def tenant_of(admin: Engine, table: str, row_id: str) -> str:
    with admin.connect() as conn:
        value = conn.execute(
            text(f"SELECT tenant_id FROM {table} WHERE id = :i"), {"i": row_id}
        ).scalar_one()
    return str(value)


def post(api: TestClient, path: str, body: dict[str, Any], **kwargs: Any) -> Any:
    headers = {**csrf(api), **kwargs.pop("headers", {})}
    return api.post(path, json=body, headers=headers, **kwargs)


def permission_matrix(api: TestClient, admin: Engine, path: str, body: dict[str, Any]) -> None:
    """Lista, ver y crear: admin y gerente sí; técnico (solo o con gerente) según el rol."""
    # Sin sesión.
    assert api.get(path).status_code == 401
    assert api.post(path, json=body).status_code == 401
    # Técnico solo: 403 en listar, ver y crear.
    sign_in(api, admin, "{technician}")
    for response in (
        api.get(path),
        api.get(f"{path}/{uuid.uuid4()}"),
        post(api, path, body),
    ):
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "forbidden"
    # Sin cabecera CSRF.
    sign_in(api, admin, "{manager}")
    no_csrf = api.post(path, json=body)
    assert no_csrf.status_code == 403
    assert no_csrf.json()["error"]["code"] == "csrf_failed"
    for roles in ("{admin}", "{manager}", "{manager,technician}"):
        sign_in(api, admin, roles)
        assert api.get(path).status_code == 200
        created = post(api, path, body)
        assert created.status_code == 201, roles
        assert api.get(f"{path}/{created.json()['id']}").status_code == 200
