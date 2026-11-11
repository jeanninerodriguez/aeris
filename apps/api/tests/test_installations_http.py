"""GET/POST /api/v1/installations: permisos, aislamiento, cliente previo y validación."""

import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine

from tests.crud_helpers import (
    TENANT_A,
    TENANT_B,
    insert_customer,
    insert_installation,
    permission_matrix,
    post,
    sign_in,
    tenant_of,
)
from tests.test_auth_http import error_of

PATH = "/api/v1/installations"


def make_body(customer_id: str, **changes: Any) -> dict[str, Any]:
    base = {
        "customer_id": customer_id,
        "name": "Sede Central",
        "address_line": "Calle Falsa 123",
        "building_use": "commercial",
    }
    return {**base, **changes}


def test_permissions(api: TestClient, tadmin: Engine) -> None:
    customer = insert_customer(tadmin, TENANT_A)
    permission_matrix(api, tadmin, PATH, make_body(customer))


def test_list_and_get_never_cross_tenants(api: TestClient, tadmin: Engine) -> None:
    mine = insert_installation(tadmin, TENANT_A, insert_customer(tadmin, TENANT_A))
    other = insert_installation(tadmin, TENANT_B, insert_customer(tadmin, TENANT_B))
    sign_in(api, tadmin, "{admin}", TENANT_A)
    ids = {i["id"] for i in api.get(PATH, params={"limit": 100}).json()["items"]}
    assert mine in ids
    assert other not in ids
    assert api.get(f"{PATH}/{mine}").status_code == 200
    response = api.get(f"{PATH}/{other}")
    assert response.status_code == 404
    assert error_of(response)["code"] == "installation_not_found"


def test_tenant_comes_only_from_the_session(api: TestClient, tadmin: Engine) -> None:
    customer = insert_customer(tadmin, TENANT_A)
    sign_in(api, tadmin, "{manager}", TENANT_A)
    assert post(api, PATH, make_body(customer, tenant_id=TENANT_B)).status_code == 422
    response = post(
        api, f"{PATH}?tenant_id={TENANT_B}", make_body(customer), headers={"X-Tenant-Id": TENANT_B}
    )
    assert response.status_code == 201
    assert tenant_of(tadmin, "installation", response.json()["id"]) == TENANT_A


def test_customer_of_another_tenant_or_missing_is_404(api: TestClient, tadmin: Engine) -> None:
    foreign = insert_customer(tadmin, TENANT_B)
    sign_in(api, tadmin, "{manager}", TENANT_A)
    for customer_id in (foreign, str(uuid.uuid4())):
        response = post(api, PATH, make_body(customer_id))
        assert response.status_code == 404
        assert error_of(response) == {
            "code": "customer_not_found",
            "message": "customer_not_found",
        }
        assert customer_id not in response.text


def test_create_happy_path_and_normalization(api: TestClient, tadmin: Engine) -> None:
    customer = insert_customer(tadmin, TENANT_A)
    sign_in(api, tadmin)
    response = post(api, PATH, make_body(customer))
    assert response.status_code == 201
    data = response.json()
    assert data["customer_id"] == customer
    for field in ("postal_code", "city", "province", "contact_name", "contact_phone",
                  "access_notes", "contract_text"):  # fmt: skip
        assert data[field] is None
    spaced = post(api, PATH, make_body(customer, name="  Sede  ", city="   ", province=" Cádiz "))
    assert spaced.json()["name"] == "Sede"
    assert spaced.json()["city"] is None
    assert spaced.json()["province"] == "Cádiz"
    assert api.get(f"{PATH}/{data['id']}").json() == data


def test_invalid_values(api: TestClient, tadmin: Engine) -> None:
    customer = insert_customer(tadmin, TENANT_A)
    sign_in(api, tadmin)
    assert post(api, PATH, make_body(customer, building_use="castle")).status_code == 422
    assert post(api, PATH, make_body(customer, name="  ")).status_code == 422
    assert post(api, PATH, make_body(customer, address_line="")).status_code == 422
    assert post(api, PATH, make_body("no-es-uuid")).status_code == 422
    for use in ("residential", "commercial", "industrial", "other"):
        assert post(api, PATH, make_body(customer, building_use=use)).status_code == 201


LIMITS = {
    "name": 200,
    "address_line": 300,
    "postal_code": 12,
    "city": 100,
    "province": 100,
    "contact_name": 200,
    "contact_phone": 30,
    "access_notes": 2000,
    "contract_text": 5000,
}


@pytest.mark.parametrize("field", list(LIMITS))
def test_length_limits_match_the_database(api: TestClient, tadmin: Engine, field: str) -> None:
    customer = insert_customer(tadmin, TENANT_A)
    sign_in(api, tadmin)
    limit = LIMITS[field]
    assert post(api, PATH, make_body(customer, **{field: "X" * limit})).status_code == 201
    too_long = post(api, PATH, make_body(customer, **{field: "X" * (limit + 1)}))
    assert too_long.status_code == 422
    assert "X" * 10 not in too_long.text


def test_list_order_filter_and_pagination(api: TestClient, tadmin: Engine) -> None:
    c1 = insert_customer(tadmin, TENANT_A)
    c2 = insert_customer(tadmin, TENANT_A)
    for name in ("b-sede", "A-sede", "c-sede"):
        insert_installation(tadmin, TENANT_A, c1, name)
    insert_installation(tadmin, TENANT_A, c2, "otra")
    sign_in(api, tadmin)
    page = api.get(PATH, params={"customer_id": c1}).json()
    assert [i["name"] for i in page["items"]] == ["A-sede", "b-sede", "c-sede"]
    assert page["total"] == 3
    second = api.get(PATH, params={"customer_id": c1, "limit": 1, "offset": 1}).json()
    assert [i["name"] for i in second["items"]] == ["b-sede"]
    assert second["total"] == 3
    assert api.get(PATH, params={"customer_id": str(uuid.uuid4())}).json()["total"] == 0
    assert api.get(PATH, params={"customer_id": "x"}).status_code == 422
    for limit in (0, 101):
        assert api.get(PATH, params={"limit": limit}).status_code == 422


def test_filter_by_foreign_customer_returns_nothing(api: TestClient, tadmin: Engine) -> None:
    foreign = insert_customer(tadmin, TENANT_B)
    insert_installation(tadmin, TENANT_B, foreign)
    sign_in(api, tadmin, "{manager}", TENANT_A)
    page = api.get(PATH, params={"customer_id": foreign}).json()
    assert page["items"] == []
    assert page["total"] == 0


def test_openapi_documents_installations(api: TestClient) -> None:
    spec = api.get("/openapi.json").json()
    assert "installations" in {t for op in spec["paths"][PATH].values() for t in op["tags"]}
    assert spec["paths"][PATH]["post"]["responses"]["404"]["content"]["application/json"]["schema"][
        "$ref"
    ].endswith("ErrorResponse")
