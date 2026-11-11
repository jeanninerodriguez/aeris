"""GET/POST /api/v1/equipment: permisos, aislamiento, instalación previa y validación."""

import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine

from tests.crud_helpers import (
    TENANT_A,
    TENANT_B,
    insert_customer,
    insert_equipment,
    insert_installation,
    permission_matrix,
    post,
    sign_in,
    tenant_of,
)
from tests.test_auth_http import error_of

PATH = "/api/v1/equipment"


def installation_of(admin: Engine, tenant: str = TENANT_A) -> str:
    return insert_installation(admin, tenant, insert_customer(admin, tenant))


def make_body(installation_id: str, **changes: Any) -> dict[str, Any]:
    return {"installation_id": installation_id, "typology": "ducted", **changes}


def test_permissions(api: TestClient, tadmin: Engine) -> None:
    permission_matrix(api, tadmin, PATH, make_body(installation_of(tadmin)))


def test_list_and_get_never_cross_tenants(api: TestClient, tadmin: Engine) -> None:
    mine = insert_equipment(tadmin, TENANT_A, installation_of(tadmin))
    other = insert_equipment(tadmin, TENANT_B, installation_of(tadmin, TENANT_B))
    sign_in(api, tadmin, "{admin}", TENANT_A)
    ids = {i["id"] for i in api.get(PATH, params={"limit": 100}).json()["items"]}
    assert mine in ids
    assert other not in ids
    assert api.get(f"{PATH}/{mine}").status_code == 200
    response = api.get(f"{PATH}/{other}")
    assert response.status_code == 404
    assert error_of(response)["code"] == "equipment_not_found"


def test_tenant_comes_only_from_the_session(api: TestClient, tadmin: Engine) -> None:
    installation = installation_of(tadmin)
    sign_in(api, tadmin, "{manager}", TENANT_A)
    assert post(api, PATH, make_body(installation, tenant_id=TENANT_B)).status_code == 422
    response = post(
        api,
        f"{PATH}?tenant_id={TENANT_B}",
        make_body(installation),
        headers={"X-Tenant-Id": TENANT_B},
    )
    assert response.status_code == 201
    assert tenant_of(tadmin, "equipment", response.json()["id"]) == TENANT_A


def test_installation_of_another_tenant_or_missing_is_404(api: TestClient, tadmin: Engine) -> None:
    foreign = installation_of(tadmin, TENANT_B)
    sign_in(api, tadmin, "{manager}", TENANT_A)
    for installation_id in (foreign, str(uuid.uuid4())):
        response = post(api, PATH, make_body(installation_id))
        assert response.status_code == 404
        assert error_of(response) == {
            "code": "installation_not_found",
            "message": "installation_not_found",
        }
        assert installation_id not in response.text


def test_create_defaults_and_normalization(api: TestClient, tadmin: Engine) -> None:
    installation = installation_of(tadmin)
    sign_in(api, tadmin)
    response = post(api, PATH, make_body(installation))
    assert response.status_code == 201
    data = response.json()
    assert data["periodicity_months"] == 6
    assert data["installation_id"] == installation
    for field in ("brand", "model", "serial_number", "location"):
        assert data[field] is None
    spaced = post(api, PATH, make_body(installation, brand="  Daikin ", model="   "))
    assert spaced.json()["brand"] == "Daikin"
    assert spaced.json()["model"] is None
    assert api.get(f"{PATH}/{data['id']}").json() == data


def test_serial_number_can_repeat(api: TestClient, tadmin: Engine) -> None:
    installation = installation_of(tadmin)
    sign_in(api, tadmin)
    assert post(api, PATH, make_body(installation, serial_number="SN-1")).status_code == 201
    assert post(api, PATH, make_body(installation, serial_number="SN-1")).status_code == 201


def test_invalid_values(api: TestClient, tadmin: Engine) -> None:
    installation = installation_of(tadmin)
    sign_in(api, tadmin)
    assert post(api, PATH, make_body(installation, typology="boiler")).status_code == 422
    assert post(api, PATH, {"installation_id": installation}).status_code == 422
    for months in (0, -1, "6", 1.5):
        assert (
            post(api, PATH, make_body(installation, periodicity_months=months)).status_code == 422
        )
    assert post(api, PATH, make_body(installation, periodicity_months=12)).status_code == 201
    for typology in ("wall_split", "cassette", "ducted", "multisplit_vrv", "fancoil",
                     "chiller", "ahu", "rooftop", "other"):  # fmt: skip
        assert post(api, PATH, make_body(installation, typology=typology)).status_code == 201


LIMITS = {"brand": 100, "model": 100, "serial_number": 100, "location": 200}


@pytest.mark.parametrize("field", list(LIMITS))
def test_length_limits_match_the_database(api: TestClient, tadmin: Engine, field: str) -> None:
    installation = installation_of(tadmin)
    sign_in(api, tadmin)
    limit = LIMITS[field]
    assert post(api, PATH, make_body(installation, **{field: "X" * limit})).status_code == 201
    too_long = post(api, PATH, make_body(installation, **{field: "X" * (limit + 1)}))
    assert too_long.status_code == 422
    assert "X" * 10 not in too_long.text


def test_list_order_filter_and_pagination(api: TestClient, tadmin: Engine) -> None:
    installation = installation_of(tadmin)
    other_installation = installation_of(tadmin)
    insert_equipment(tadmin, TENANT_A, installation, "Zanussi", "A")
    insert_equipment(tadmin, TENANT_A, installation, "Daikin", "Z")
    insert_equipment(tadmin, TENANT_A, installation, "Daikin", "B")
    insert_equipment(tadmin, TENANT_A, installation, None, None)
    insert_equipment(tadmin, TENANT_A, other_installation, "Otra", "X")
    sign_in(api, tadmin)
    page = api.get(PATH, params={"installation_id": installation}).json()
    assert [(i["brand"], i["model"]) for i in page["items"]] == [
        ("Daikin", "B"),
        ("Daikin", "Z"),
        ("Zanussi", "A"),
        (None, None),
    ]
    assert page["total"] == 4
    second = api.get(PATH, params={"installation_id": installation, "limit": 2, "offset": 2}).json()
    assert [i["brand"] for i in second["items"]] == ["Zanussi", None]
    assert api.get(PATH, params={"installation_id": "x"}).status_code == 422
    for limit in (0, 101):
        assert api.get(PATH, params={"limit": limit}).status_code == 422


def test_filter_by_foreign_installation_returns_nothing(api: TestClient, tadmin: Engine) -> None:
    foreign = installation_of(tadmin, TENANT_B)
    insert_equipment(tadmin, TENANT_B, foreign)
    sign_in(api, tadmin, "{manager}", TENANT_A)
    page = api.get(PATH, params={"installation_id": foreign}).json()
    assert (page["items"], page["total"]) == ([], 0)


def test_openapi_documents_equipment(api: TestClient) -> None:
    spec = api.get("/openapi.json").json()
    assert "equipment" in {t for op in spec["paths"][PATH].values() for t in op["tags"]}
    assert spec["paths"][PATH]["get"]["responses"]["403"]["content"]["application/json"]["schema"][
        "$ref"
    ].endswith("ErrorResponse")
