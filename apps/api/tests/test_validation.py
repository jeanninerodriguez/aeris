"""Tipos de texto de aeris.validation: NUL y surrogates sueltos se rechazan sin eco del valor."""

import json
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import TypeAdapter, ValidationError
from sqlalchemy import Engine, text

from aeris import validation
from tests.crud_helpers import TENANT_A, insert_customer, insert_installation, sign_in
from tests.test_auth_http import csrf, error_of
from tests.wo_helpers import MANAGER, as_user, create_body, insert_work_order, make_site, new_user
from tests.wo_helpers import PATH as WO_PATH

TEXT_TYPES = [
    "Required200",
    "Required300",
    "Required2000",
    "Optional12",
    "Optional30",
    "Optional100",
    "Optional200",
    "Optional254",
    "Optional2000",
    "Optional5000",
    "TaxId",
]
LONE_SURROGATES = ["\ud800", "ab\udc00cd", "x\ud83dy\ude00z"]
MESSAGE = "caracter no permitido"


def adapter(name: str) -> "TypeAdapter[Any]":
    return TypeAdapter(getattr(validation, name))


def error_text(name: str, value: str) -> str:
    with pytest.raises(ValidationError) as info:
        adapter(name).validate_python(value)
    return str(info.value)


def messages(name: str, value: str) -> list[str]:
    with pytest.raises(ValidationError) as info:
        adapter(name).validate_python(value)
    return [e["msg"] for e in info.value.errors(include_input=False)]


# ---- Esquema


@pytest.mark.parametrize("type_name", TEXT_TYPES)
@pytest.mark.parametrize("value", LONE_SURROGATES)
def test_lone_surrogate_is_rejected_without_echo(type_name: str, value: str) -> None:
    with pytest.raises(ValidationError) as info:
        adapter(type_name).validate_python(value)
    # Sin input: lo que expone la API (el manejador de errores nunca incluye el valor).
    errors = info.value.errors(include_input=False, include_url=False)
    rendered = json.dumps(errors, default=str).lower()
    assert "\\ud" not in rendered and value not in rendered


@pytest.mark.parametrize("type_name", TEXT_TYPES)
@pytest.mark.parametrize("value", LONE_SURROGATES)
def test_lone_surrogate_message_equals_nul_message(type_name: str, value: str) -> None:
    nul = messages(type_name, "a\x00b")
    assert nul and MESSAGE in nul[0]
    if type_name.startswith("Required"):
        # En los Required* Pydantic rechaza el surrogate antes (error nativo string_unicode),
        # con StringConstraints, y nuestro validador no llega a ejecutarse: basta con que
        # sea un error de validación sin eco del valor y sobre el campo correcto.
        with pytest.raises(ValidationError) as info:
            adapter(type_name).validate_python(value)
        errors = info.value.errors(include_input=False)
        assert len(errors) == 1
        assert errors[0]["type"] in ("string_unicode", "value_error")
        assert errors[0]["loc"] == ()
        assert value not in json.dumps(errors, default=str)
    else:
        assert messages(type_name, value) == nul


@pytest.mark.parametrize("type_name", TEXT_TYPES)
def test_valid_surrogate_pair_still_passes(type_name: str) -> None:
    assert adapter(type_name).validate_python("ab😀cd") in ("ab😀cd", "AB😀CD")


@pytest.mark.parametrize("type_name", TEXT_TYPES)
def test_nul_is_still_rejected(type_name: str) -> None:
    assert MESSAGE in messages(type_name, "a\x00b")[0]
    assert "\x00" not in error_text(type_name, "a\x00b")


# ---- HTTP con JSON crudo (escape \ud800)


def raw_post(api: TestClient, path: str, payload: dict[str, Any]) -> Any:
    raw = json.dumps(payload, ensure_ascii=True)
    return api.post(path, content=raw, headers={**csrf(api), "content-type": "application/json"})


def assert_field_error_without_echo(response: Any, value: str) -> None:
    assert response.status_code == 422, response.text
    assert error_of(response)["code"] == "validation_error"
    assert value not in response.text and "ud800" not in response.text.lower()


def count(admin: Engine, sql: str, **params: Any) -> int:
    with admin.connect() as conn:
        return int(conn.execute(text(sql), params).scalar_one())


@pytest.mark.parametrize("field", ["name", "tax_id", "contact_name"])
@pytest.mark.parametrize("value", LONE_SURROGATES)
def test_customer_lone_surrogate_is_422(
    api: TestClient, tadmin: Engine, field: str, value: str
) -> None:
    sign_in(api, tadmin, "{manager}", TENANT_A)
    sql = "SELECT count(*) FROM customer WHERE tenant_id = :t"
    before = count(tadmin, sql, t=TENANT_A)
    body = {"type": "individual", "name": "Ana Ficticia", "report_language": "es", field: value}
    response = raw_post(api, "/api/v1/customers", body)
    assert_field_error_without_echo(response, value)
    assert count(tadmin, sql, t=TENANT_A) == before


@pytest.mark.parametrize("field", ["brand", "location"])
@pytest.mark.parametrize("value", LONE_SURROGATES)
def test_equipment_lone_surrogate_is_422(
    api: TestClient, tadmin: Engine, field: str, value: str
) -> None:
    installation = insert_installation(tadmin, TENANT_A, insert_customer(tadmin, TENANT_A))
    sign_in(api, tadmin, "{manager}", TENANT_A)
    sql = "SELECT count(*) FROM equipment WHERE installation_id = :i"
    response = raw_post(
        api,
        "/api/v1/equipment",
        {"installation_id": installation, "typology": "ducted", field: value},
    )
    assert_field_error_without_echo(response, value)
    assert count(tadmin, sql, i=installation) == 0


@pytest.mark.parametrize("field", ["reason", "description"])
@pytest.mark.parametrize("value", LONE_SURROGATES)
def test_work_order_create_lone_surrogate_is_422(
    api: TestClient, tadmin: Engine, field: str, value: str
) -> None:
    site = make_site(tadmin)
    as_user(api, new_user(tadmin, MANAGER))
    response = raw_post(api, WO_PATH, create_body(site, **{field: value}))
    assert_field_error_without_echo(response, value)
    sql = "SELECT count(*) FROM work_order WHERE installation_id = :i"
    assert count(tadmin, sql, i=site.installation) == 0


@pytest.mark.parametrize("value", LONE_SURROGATES)
def test_request_fix_reason_lone_surrogate_is_422(
    api: TestClient, tadmin: Engine, value: str
) -> None:
    wo = insert_work_order(tadmin, make_site(tadmin), status="pending_approval")
    as_user(api, new_user(tadmin, MANAGER))
    response = raw_post(
        api,
        f"{WO_PATH}/{wo}/transitions/request-fix",
        {"reason": value, "unlocked_blocks": ["photos"]},
    )
    assert_field_error_without_echo(response, value)
    status = count(
        tadmin,
        "SELECT count(*) FROM work_order WHERE id = :w AND status = 'pending_approval'",
        w=wo,
    )
    assert status == 1
