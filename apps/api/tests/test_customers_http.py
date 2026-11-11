"""GET/POST /api/v1/customers: permisos, aislamiento entre empresas, validación y NIF."""

import logging
import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from tests.crud_helpers import (
    TENANT_A,
    TENANT_B,
    insert_customer,
    permission_matrix,
    post,
    sign_in,
    tenant_of,
)
from tests.test_auth_http import error_of

PATH = "/api/v1/customers"
BODY: dict[str, Any] = {"type": "individual", "name": "Ana Ficticia", "report_language": "es"}


def body(**changes: Any) -> dict[str, Any]:
    return {**BODY, **changes}


# ------------------------------------------------------------ permisos y aislamiento


def test_permissions(api: TestClient, tadmin: Engine) -> None:
    permission_matrix(api, tadmin, PATH, BODY)


def test_list_and_get_never_cross_tenants(api: TestClient, tadmin: Engine) -> None:
    mine = insert_customer(tadmin, TENANT_A, "Cliente de A")
    other = insert_customer(tadmin, TENANT_B, "Cliente de B")
    sign_in(api, tadmin, "{manager}", TENANT_A)
    page = api.get(PATH, params={"limit": 100}).json()
    ids = {item["id"] for item in page["items"]}
    assert mine in ids
    assert other not in ids
    assert api.get(f"{PATH}/{mine}").status_code == 200
    response = api.get(f"{PATH}/{other}")
    assert response.status_code == 404
    assert error_of(response) == {"code": "customer_not_found", "message": "customer_not_found"}
    assert api.get(f"{PATH}/{uuid.uuid4()}").status_code == 404


def test_tenant_comes_only_from_the_session(api: TestClient, tadmin: Engine) -> None:
    sign_in(api, tadmin, "{manager}", TENANT_A)
    # En el cuerpo: se rechaza.
    assert post(api, PATH, body(tenant_id=TENANT_B)).status_code == 422
    # En la query y en cabeceras: se ignora.
    response = post(
        api,
        f"{PATH}?tenant_id={TENANT_B}",
        body(name="Con intento"),
        headers={"X-Tenant-Id": TENANT_B},
    )
    assert response.status_code == 201
    assert "tenant_id" not in response.json()
    assert tenant_of(tadmin, "customer", response.json()["id"]) == TENANT_A
    listed = api.get(PATH, params={"tenant_id": TENANT_B, "limit": 100}).json()["items"]
    assert response.json()["id"] in {i["id"] for i in listed}


# ------------------------------------------------------------ lista


def test_list_orders_by_name_case_insensitive_and_paginates(
    api: TestClient, tadmin: Engine
) -> None:
    # Empresa propia de la prueba: usa un nombre-prefijo único para filtrar el resultado.
    tag = uuid.uuid4().hex[:8]
    for name in ("b-" + tag, "A-" + tag, "c-" + tag):
        insert_customer(tadmin, TENANT_A, name)
    sign_in(api, tadmin, "{admin}", TENANT_A)
    everything = api.get(PATH, params={"limit": 100}).json()
    names = [i["name"] for i in everything["items"]]
    mine = [n for n in names if n.endswith(tag)]
    assert mine == ["A-" + tag, "b-" + tag, "c-" + tag]
    assert names == sorted(names, key=str.lower)
    assert everything["total"] == len(names)
    assert (everything["limit"], everything["offset"]) == (100, 0)
    page = api.get(PATH, params={"limit": 2, "offset": 1}).json()
    assert [i["name"] for i in page["items"]] == names[1:3]
    assert page["total"] == len(names)
    assert (page["limit"], page["offset"]) == (2, 1)
    assert api.get(PATH).json()["limit"] == 50


@pytest.mark.parametrize("params", [{"limit": 0}, {"limit": 101}, {"offset": -1}, {"limit": "x"}])
def test_list_rejects_bad_pagination(
    api: TestClient, tadmin: Engine, params: dict[str, Any]
) -> None:
    sign_in(api, tadmin)
    assert api.get(PATH, params=params).status_code == 422


# ------------------------------------------------------------ crear


def test_create_happy_path_with_optionals_none(api: TestClient, tadmin: Engine) -> None:
    sign_in(api, tadmin)
    response = post(api, PATH, BODY)
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "Ana Ficticia"
    assert data["type"] == "individual"
    assert data["report_language"] == "es"
    for field in ("tax_id", "contact_name", "contact_phone", "contact_email"):
        assert data[field] is None
    assert data["id"]
    assert data["created_at"]
    assert api.get(f"{PATH}/{data['id']}").json() == data


def test_create_normalizes_text(api: TestClient, tadmin: Engine) -> None:
    sign_in(api, tadmin)
    response = post(
        api,
        PATH,
        body(name="  Ana   ", contact_name="   ", contact_phone=" 600 000 000 ", contact_email=""),
    )
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "Ana"
    assert data["contact_name"] is None
    assert data["contact_phone"] == "600 000 000"
    assert data["contact_email"] is None


def test_tax_id_is_uppercased_without_spaces_and_blank_is_null(
    api: TestClient, tadmin: Engine
) -> None:
    sign_in(api, tadmin)
    tag = uuid.uuid4().hex[:6].upper()
    response = post(api, PATH, body(tax_id=f" b-{tag.lower()} 345 "))
    assert response.status_code == 201
    assert response.json()["tax_id"] == f"B-{tag}345"
    blank = post(api, PATH, body(tax_id="   "))
    assert blank.status_code == 201
    assert blank.json()["tax_id"] is None


def test_two_customers_without_tax_id_are_fine(api: TestClient, tadmin: Engine) -> None:
    sign_in(api, tadmin)
    assert post(api, PATH, body(name="Uno")).status_code == 201
    assert post(api, PATH, body(name="Dos")).status_code == 201


def test_company_requires_tax_id_individual_does_not(api: TestClient, tadmin: Engine) -> None:
    sign_in(api, tadmin)
    assert post(api, PATH, body(type="company")).status_code == 422
    assert post(api, PATH, body(type="company", tax_id="  ")).status_code == 422
    tag = uuid.uuid4().hex[:6]
    assert post(api, PATH, body(type="company", tax_id=f"CIF{tag}")).status_code == 201
    assert post(api, PATH, body(type="individual")).status_code == 201


def test_report_language_is_required_and_enums_are_checked(api: TestClient, tadmin: Engine) -> None:
    sign_in(api, tadmin)
    missing = {k: v for k, v in BODY.items() if k != "report_language"}
    assert post(api, PATH, missing).status_code == 422
    assert post(api, PATH, body(report_language="fr")).status_code == 422
    assert post(api, PATH, body(report_language="en")).status_code == 201
    assert post(api, PATH, body(type="other")).status_code == 422
    assert post(api, PATH, body(name="   ")).status_code == 422
    assert post(api, PATH, body(name="a\x00b")).status_code == 422


LIMITS = {
    "name": 200,
    "tax_id": 32,
    "contact_name": 200,
    "contact_phone": 30,
    "contact_email": 254,
}


@pytest.mark.parametrize("field", list(LIMITS))
def test_length_limits_match_the_database(api: TestClient, tadmin: Engine, field: str) -> None:
    sign_in(api, tadmin)
    limit = LIMITS[field]
    ok = post(api, PATH, body(**{field: "X" * limit}))
    assert ok.status_code == 201, field
    too_long = post(api, PATH, body(**{field: "X" * (limit + 1)}))
    assert too_long.status_code == 422
    assert "X" * 10 not in too_long.text  # sin eco del valor


def test_validation_errors_do_not_echo_values(api: TestClient, tadmin: Engine) -> None:
    sign_in(api, tadmin)
    response = post(api, PATH, body(type="valor-secreto-123"))
    assert response.status_code == 422
    assert "valor-secreto-123" not in response.text


# ------------------------------------------------------------ NIF duplicado


def test_duplicate_tax_id_is_409_without_leaks(
    api: TestClient, tadmin: Engine, caplog: pytest.LogCaptureFixture
) -> None:
    sign_in(api, tadmin, "{manager}", TENANT_A)
    tag = uuid.uuid4().hex[:8].upper()
    nif = f"Z{tag}"
    assert post(api, PATH, body(tax_id=nif)).status_code == 201
    with caplog.at_level(logging.DEBUG):
        response = post(api, PATH, body(name="Otra", tax_id=f" z{tag.lower()} "))
    assert response.status_code == 409
    assert error_of(response) == {
        "code": "customer_tax_id_exists",
        "message": "customer_tax_id_exists",
    }
    dump = response.text.lower()
    for forbidden in (tag.lower(), "customer_tenant_tax_id_key", "duplicate", "detail", "insert"):
        assert forbidden not in dump
    logs = "".join(r.getMessage() + repr(r.__dict__) for r in caplog.records).lower()
    assert tag.lower() not in logs
    # La transacción no deja nada a medias y la sesión sigue funcionando.
    with tadmin.connect() as conn:
        count = conn.execute(
            text("SELECT count(*) FROM customer WHERE tax_id = :x AND tenant_id = :t"),
            {"x": nif, "t": TENANT_A},
        ).scalar_one()
    assert count == 1
    assert api.get(PATH).status_code == 200


def test_same_tax_id_in_another_tenant_is_allowed(api: TestClient, tadmin: Engine) -> None:
    tag = uuid.uuid4().hex[:8].upper()
    insert_customer(tadmin, TENANT_B, "De B", tax_id=f"Y{tag}")
    sign_in(api, tadmin, "{manager}", TENANT_A)
    assert post(api, PATH, body(tax_id=f"Y{tag}")).status_code == 201


def test_openapi_documents_customers(api: TestClient) -> None:
    spec = api.get("/openapi.json").json()
    assert "customers" in {t for op in spec["paths"][PATH].values() for t in op["tags"]}
    assert spec["paths"][PATH]["post"]["responses"]["409"]["content"]["application/json"]["schema"][
        "$ref"
    ].endswith("ErrorResponse")
