"""GET /api/v1/work-orders: filtros `number`, `customer` y `technician_id`."""

import io
import logging
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import TypeAdapter, ValidationError
from sqlalchemy import Engine, text

from aeris import validation
from aeris.logging import JsonFormatter
from aeris.reports.model import report_number
from tests.conftest import TENANT_A, TENANT_B
from tests.crud_helpers import insert_customer, insert_equipment, insert_installation
from tests.test_auth_http import error_of
from tests.wo_helpers import (
    ADMIN,
    MANAGER,
    MANAGER_TECH,
    PATH,
    TECH,
    Site,
    as_user,
    insert_work_order,
    make_site,
    new_user,
)

FILTERS = ("number", "customer", "technician_id")


@pytest.fixture(autouse=True)
def no_work_orders(tadmin: Engine) -> None:
    """La BD es del módulo: cada test parte sin OT para poder afirmar conjuntos exactos."""
    with tadmin.begin() as conn:
        conn.execute(text("TRUNCATE work_order CASCADE"))


def site_for(admin: Engine, customer_name: str, tenant: str = TENANT_A) -> Site:
    """Como make_site, con el nombre de cliente indicado."""
    customer = insert_customer(admin, tenant, name=customer_name)
    installation = insert_installation(admin, tenant, customer)
    equipment = [insert_equipment(admin, tenant, installation)]
    manager = new_user(admin, MANAGER, tenant)["id"]
    return Site(tenant, customer, installation, equipment, manager)


def hex_id(prefix: str, fill: str = "0") -> str:
    """UUID que empieza por `prefix` y se rellena hasta 32 caracteres hexadecimales."""
    return str(uuid.UUID(hex=prefix.ljust(32, fill)))


def search(api: TestClient, **params: Any) -> dict[str, Any]:
    response = api.get(PATH, params=params)
    assert response.status_code == 200, response.text
    page: dict[str, Any] = response.json()
    return page


def found(api: TestClient, **params: Any) -> set[str]:
    """Ids devueltos, comprobando que el total es coherente con ellos (todo cabe en una página)."""
    page = search(api, limit=100, **params)
    ids = [item["id"] for item in page["items"]]
    assert page["total"] == len(ids) == len(set(ids))
    return set(ids)


def sign_in_as(
    api: TestClient, admin: Engine, roles: str, tenant: str = TENANT_A
) -> dict[str, str]:
    user = new_user(admin, roles, tenant)
    as_user(api, user)
    return user


# ---- number


def test_number_matches_the_report_number_prefix(api: TestClient, tadmin: Engine) -> None:
    site = make_site(tadmin)
    prefixes = ("391e5ec9", "391e5ec8", "391f0000", "39200000", "3900ffff", "a91e5ec9")
    ids = [insert_work_order(tadmin, site, wo_id=hex_id(p, "7")) for p in prefixes]
    ids += [insert_work_order(tadmin, site) for _ in range(5)]  # ids aleatorios
    sign_in_as(api, tadmin, MANAGER)
    # Longitudes de 1 a 8, pares e impares, en mayúsculas y minúsculas.
    for length in range(1, 9):
        for term in ("391e5ec9"[:length], "391E5EC9"[:length]):
            expected = {i for i in ids if report_number(uuid.UUID(i)).startswith(term.upper())}
            assert found(api, number=term) == expected, term
    assert found(api, number="391") == {ids[0], ids[1], ids[2]} | {
        i for i in ids[len(prefixes) :] if report_number(uuid.UUID(i)).startswith("391")
    }
    # El número tal y como lo ve el usuario encuentra su OT.
    for wo in ids:
        assert wo in found(api, number=report_number(uuid.UUID(wo)))


@pytest.mark.parametrize("prefix", ["7", "391", "391e5", "391e5ec", "391e5ec9", "00000000"])
def test_number_range_edges(api: TestClient, tadmin: Engine, prefix: str) -> None:
    site = make_site(tadmin)
    low = int(prefix.ljust(32, "0"), 16)
    high = int(prefix.ljust(32, "f"), 16)
    inside = {insert_work_order(tadmin, site, wo_id=str(uuid.UUID(int=n))) for n in (low, high)}
    for n in (low - 1, high + 1):
        if 0 <= n < 2**128:
            insert_work_order(tadmin, site, wo_id=str(uuid.UUID(int=n)))
    sign_in_as(api, tadmin, MANAGER)
    assert found(api, number=prefix) == inside


def test_number_upper_limit(api: TestClient, tadmin: Engine) -> None:
    site = make_site(tadmin)
    inside = {
        insert_work_order(tadmin, site, wo_id=hex_id("ffffffff", fill)) for fill in ("0", "f")
    }
    outside = insert_work_order(tadmin, site, wo_id=hex_id("fffffffe", "f"))
    sign_in_as(api, tadmin, MANAGER)
    assert found(api, number="FFFFFFFF") == inside
    assert found(api, number="fffffffe") == {outside}
    assert found(api, number="F") == inside | {outside}


def test_number_without_matches(api: TestClient, tadmin: Engine) -> None:
    insert_work_order(tadmin, make_site(tadmin), wo_id=hex_id("11111111"))
    sign_in_as(api, tadmin, MANAGER)
    assert search(api, number="22") == {"items": [], "total": 0, "limit": 50, "offset": 0}


# ---- customer


def test_customer_matches_inside_the_name_ignoring_case(api: TestClient, tadmin: Engine) -> None:
    bakery = insert_work_order(tadmin, site_for(tadmin, "Panadería La Espiga"))
    hotel = insert_work_order(tadmin, site_for(tadmin, "Hotel Miramar"))
    sign_in_as(api, tadmin, MANAGER)
    for term in ("espiga", "ESPIGA", "La Esp", "Panadería La Espiga", "  espiga \t "):
        assert found(api, customer=term) == {bakery}, term
    assert found(api, customer="ar") == {hotel}
    assert found(api, customer="no existe") == set()


def test_customer_includes_every_installation_of_the_customer(
    api: TestClient, tadmin: Engine
) -> None:
    site = site_for(tadmin, "Clínica Doble Sede")
    second = insert_installation(tadmin, TENANT_A, site.customer, "Segunda sede")
    equipment = insert_equipment(tadmin, TENANT_A, second)
    other_site = Site(TENANT_A, site.customer, second, [equipment], site.manager)
    wanted = {insert_work_order(tadmin, site), insert_work_order(tadmin, other_site)}
    insert_work_order(tadmin, site_for(tadmin, "Otro Cliente"))
    sign_in_as(api, tadmin, MANAGER)
    assert found(api, customer="doble sede") == wanted


def test_customer_matches_the_customer_name_not_the_installation(
    api: TestClient, tadmin: Engine
) -> None:
    insert_work_order(tadmin, make_site(tadmin))  # instalación «Instalación Ficticia»
    sign_in_as(api, tadmin, MANAGER)
    assert found(api, customer="Instalación") == set()


@pytest.mark.parametrize(
    ("name", "term"),
    [
        ("Peñalver Frío", "PEÑALVER"),
        ("PEÑALVER FRÍO", "peñalver"),
        ("Peñalver Frío", "FRÍO"),
        ("CLIMATIZACIÓN ÁGUEDA", "climatización águeda"),
        ("climatización águeda", "ÓN ÁGU"),
        ("Ñúñez e hijos", "ñÚÑ"),
        ("Pingüino Ürban", "PINGÜINO ürb"),
    ],
)
def test_customer_case_folding_of_spanish_letters(
    api: TestClient, tadmin: Engine, name: str, term: str
) -> None:
    wo = insert_work_order(tadmin, site_for(tadmin, name))
    insert_work_order(tadmin, site_for(tadmin, "Penalver Frio Ñ"))
    sign_in_as(api, tadmin, MANAGER)
    assert found(api, customer=term) == {wo}


@pytest.mark.parametrize(
    ("term", "literal", "decoy"),
    [
        ("0% Frio", "100% Frio", "100 grados Frio"),
        ("A_B", "Taller A_B", "Taller AxB"),
        ("a\\b", "Obras a\\b", "Obras ab"),
        ("%%", "Raro %% SL", "Normal SL"),
        ("__", "Raro __ SL", "Normal SL"),
        ("\\\\", "Raro \\\\ SL", "Raro \\ SL"),
        ("\\%", "Raro \\% SL", "Raro % SL"),
        ("y/o", "Frío y/o Calor", "Frío yo Calor"),
        ("/_", "Raro /_ SL", "Raro /x SL"),
    ],
)
def test_customer_wildcards_are_literal_text(
    api: TestClient, tadmin: Engine, term: str, literal: str, decoy: str
) -> None:
    wo = insert_work_order(tadmin, site_for(tadmin, literal))
    insert_work_order(tadmin, site_for(tadmin, decoy))
    sign_in_as(api, tadmin, MANAGER)
    assert found(api, customer=term) == {wo}


def test_customer_sql_looking_text_is_just_text(api: TestClient, tadmin: Engine) -> None:
    insert_work_order(tadmin, make_site(tadmin))
    sign_in_as(api, tadmin, MANAGER)
    assert found(api, customer="' OR '1'='1") == set()


def test_customer_length_limits_after_trimming(api: TestClient, tadmin: Engine) -> None:
    wo = insert_work_order(tadmin, site_for(tadmin, "Ñ" * 120))
    insert_work_order(tadmin, site_for(tadmin, "Nombre Distinto"))
    sign_in_as(api, tadmin, MANAGER)
    for term in ("ññ", "ñ" * 100, "   " + "ñ" * 100 + "   "):
        assert found(api, customer=term) == {wo}


# ---- technician_id


def test_technician_filter(api: TestClient, tadmin: Engine) -> None:
    site = make_site(tadmin)
    one, two = new_user(tadmin, TECH), new_user(tadmin, MANAGER_TECH)
    mine = {
        insert_work_order(tadmin, site, status="assigned", technician=one["id"]) for _ in range(2)
    }
    theirs = insert_work_order(tadmin, site, status="assigned", technician=two["id"])
    insert_work_order(tadmin, site)  # sin asignar
    sign_in_as(api, tadmin, MANAGER)
    assert found(api, technician_id=one["id"]) == mine
    assert found(api, technician_id=one["id"].upper()) == mine
    assert found(api, technician_id=two["id"]) == {theirs}


def test_technician_filter_for_unknown_or_foreign_technician_is_empty(
    api: TestClient, tadmin: Engine
) -> None:
    tech_a = new_user(tadmin, TECH, TENANT_A)
    tech_b = new_user(tadmin, TECH, TENANT_B)
    insert_work_order(tadmin, make_site(tadmin), status="assigned", technician=tech_a["id"])
    insert_work_order(
        tadmin, make_site(tadmin, TENANT_B), status="assigned", technician=tech_b["id"]
    )
    sign_in_as(api, tadmin, MANAGER)
    for technician in (tech_b["id"], str(uuid.uuid4())):
        page = search(api, technician_id=technician)
        assert (page["items"], page["total"]) == ([], 0)


# ---- Combinaciones, total y paginación


def test_filters_combine_with_and(api: TestClient, tadmin: Engine) -> None:
    target_site = site_for(tadmin, "Hotel Combinado")
    other_site = site_for(tadmin, "Bar Distinto")
    tech, other_tech = new_user(tadmin, TECH), new_user(tadmin, TECH)

    def add(prefix: str, site: Site, technician: str, status: str) -> str:
        wo_id = str(uuid.UUID(hex=prefix + uuid.uuid4().hex[len(prefix) :]))
        return insert_work_order(tadmin, site, wo_id=wo_id, technician=technician, status=status)

    target = add("abc", target_site, tech["id"], "assigned")
    # Cada una falla exactamente en un filtro.
    bad_number = add("abd", target_site, tech["id"], "assigned")
    bad_customer = add("abc", other_site, tech["id"], "assigned")
    bad_technician = add("abc", target_site, other_tech["id"], "assigned")
    bad_status = add("abc", target_site, tech["id"], "in_progress")
    sign_in_as(api, tadmin, MANAGER)
    params = {
        "number": "ABC",
        "customer": "combinado",
        "technician_id": tech["id"],
        "status": "assigned",
    }
    assert found(api, **params) == {target}
    for name, extra in (
        ("number", bad_number),
        ("customer", bad_customer),
        ("technician_id", bad_technician),
        ("status", bad_status),
    ):
        without = {key: value for key, value in params.items() if key != name}
        assert found(api, **without) == {target, extra}, name


def test_total_and_pagination_follow_the_filters(api: TestClient, tadmin: Engine) -> None:
    site = site_for(tadmin, "Cliente Paginado")
    tech = new_user(tadmin, TECH)
    now = datetime.now(UTC)
    matching = [
        insert_work_order(
            tadmin,
            site,
            wo_id=str(uuid.UUID(hex="cc" + uuid.uuid4().hex[2:])),
            status="assigned",
            technician=tech["id"],
            created_at=now - timedelta(minutes=n),
        )
        for n in range(5)
    ]
    noise = site_for(tadmin, "Ruido")
    for _ in range(3):
        insert_work_order(tadmin, noise, wo_id=str(uuid.UUID(hex="dd" + uuid.uuid4().hex[2:])))
    sign_in_as(api, tadmin, MANAGER)
    for params in (
        {"number": "cc"},
        {"customer": "paginado"},
        {"technician_id": tech["id"]},
        {"number": "cc", "customer": "paginado", "technician_id": tech["id"]},
    ):
        seen: list[str] = []
        for offset in (0, 2, 4):
            page = search(api, limit=2, offset=offset, **params)
            assert (page["total"], page["limit"], page["offset"]) == (5, 2, offset), params
            seen += [item["id"] for item in page["items"]]
        assert seen == matching, params
        beyond = search(api, limit=2, offset=10, **params)
        assert (beyond["items"], beyond["total"]) == ([], 5)


def test_filtered_items_keep_the_same_shape(api: TestClient, tadmin: Engine) -> None:
    site = site_for(tadmin, "Forma Estable")
    tech = new_user(tadmin, TECH)
    wo = insert_work_order(tadmin, site, status="assigned", technician=tech["id"])
    insert_work_order(tadmin, make_site(tadmin))
    sign_in_as(api, tadmin, MANAGER)
    unfiltered = {item["id"]: item for item in search(api, limit=100)["items"]}
    page = search(api, customer="estable", technician_id=tech["id"], number=wo[:8])
    assert page["items"] == [unfiltered[wo]]


# ---- Valores no válidos


@pytest.mark.parametrize(
    ("name", "value"),
    [
        ("number", ""),
        ("number", "391e5ec9a"),
        ("number", "zzqx"),
        ("number", "39-1e"),
        ("number", " 391"),
        ("number", "391 "),
        ("number", "391\n"),
        ("number", "0x39"),
        ("number", "39%"),
        ("number", "\uff13\uff19"),  # dígitos de ancho completo
        ("number", "\u0663\u0669"),  # dígitos árabes
        ("customer", ""),
        ("customer", "q"),
        ("customer", "   q   "),
        ("customer", "      "),
        ("customer", "q" * 101),
        ("customer", "qz\x00qz"),
        ("technician_id", ""),
        ("technician_id", "zzqx-no-es-uuid"),
        ("technician_id", "12345678-1234-1234-1234-12345678901Q"),
    ],
)
def test_invalid_values_are_422_without_echo(
    api: TestClient, tadmin: Engine, name: str, value: str
) -> None:
    sign_in_as(api, tadmin, MANAGER)
    response = api.get(PATH, params={name: value})
    assert response.status_code == 422, response.text
    error = error_of(response)
    assert error["code"] == "validation_error"
    assert set(error) == {"code", "message", "fields"}
    assert [field["loc"] for field in error["fields"]] == [["query", name]]
    message = error["fields"][0]["message"]
    if len(value.strip()) > 2:
        assert value not in response.text and value.strip() not in message
    if name == "technician_id":
        # Mensaje fijo: el de Pydantic cita caracteres de la entrada («found `z` at 0»).
        assert message == "Value error, identificador no valido"


@pytest.mark.parametrize("term", ["ab\ud800", "\udfffab", "ab\x00"])
def test_customer_rejects_nul_and_lone_surrogates(term: str) -> None:
    # Por HTTP un surrogate no llega (la query se decodifica con U+FFFD): se prueba el tipo.
    with pytest.raises(ValidationError):
        TypeAdapter(validation.CustomerSearch).validate_python(term)


# ---- Visibilidad del técnico


def test_technician_never_sees_foreign_work_orders_with_any_filter(
    api: TestClient, tadmin: Engine
) -> None:
    mine_site = site_for(tadmin, "Compartido Norte")
    foreign_site = site_for(tadmin, "Compartido Sur")
    me, other = new_user(tadmin, TECH), new_user(tadmin, TECH)
    mine = insert_work_order(
        tadmin, mine_site, wo_id=hex_id("ee01"), status="assigned", technician=me["id"]
    )
    foreign = insert_work_order(
        tadmin, foreign_site, wo_id=hex_id("ee02"), status="assigned", technician=other["id"]
    )
    insert_work_order(tadmin, foreign_site, wo_id=hex_id("ee03"))
    as_user(api, me)
    assert found(api, number="ee") == {mine}
    assert found(api, number=foreign[:8]) == set()
    assert found(api, customer="compartido") == {mine}
    assert found(api, customer="compartido sur") == set()
    assert found(api, technician_id=me["id"]) == {mine}
    assert found(api, technician_id=other["id"]) == set()
    values = {
        "number": foreign[:8],
        "customer": "compartido sur",
        "technician_id": other["id"],
        "status": "assigned",
    }
    for mask in range(1, 2 ** len(values)):
        params = {k: v for i, (k, v) in enumerate(values.items()) if mask & (1 << i)}
        assert found(api, **params) <= {mine}, params


# ---- Aislamiento entre empresas


@pytest.mark.parametrize("roles", [ADMIN, MANAGER, MANAGER_TECH, TECH])
def test_tenant_isolation_with_every_filter(api: TestClient, tadmin: Engine, roles: str) -> None:
    # Mismo nombre de cliente y mismo prefijo de número en las dos empresas.
    site_a = site_for(tadmin, "Gemelos Climatización", TENANT_A)
    site_b = site_for(tadmin, "Gemelos Climatización", TENANT_B)
    user_a = new_user(tadmin, roles, TENANT_A)
    tech_b = new_user(tadmin, TECH, TENANT_B)
    wo_a = insert_work_order(
        tadmin, site_a, wo_id=hex_id("beef0001"), status="assigned", technician=user_a["id"]
    )
    wo_b = insert_work_order(
        tadmin, site_b, wo_id=hex_id("beef0002"), status="assigned", technician=tech_b["id"]
    )
    as_user(api, user_a)
    assert found(api, number="beef") == {wo_a}
    assert found(api, customer="gemelos") == {wo_a}
    assert found(api, technician_id=user_a["id"]) == {wo_a}
    assert found(api, number=wo_b[:8]) == set()
    assert found(api, technician_id=tech_b["id"]) == set()
    everything_b = {
        "number": wo_b[:8],
        "customer": "gemelos",
        "technician_id": tech_b["id"],
        "status": "assigned",
    }
    assert found(api, **everything_b) == set()
    everything_a = {**everything_b, "number": wo_a[:8], "technician_id": user_a["id"]}
    assert found(api, **everything_a) == {wo_a}
    # Y desde B, solo lo de B con los mismos filtros.
    sign_in_as(api, tadmin, MANAGER, TENANT_B)
    assert found(api, number="beef", customer="gemelos") == {wo_b}
    assert found(api, **everything_b) == {wo_b}
    assert found(api, **everything_a) == set()


def test_filters_require_a_session(api: TestClient) -> None:
    for name in FILTERS:
        assert api.get(PATH, params={name: "abcdef"}).status_code == 401


# ---- Logs y OpenAPI


class _ApiLogsOnly(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        # httpx es el cliente del test (registra su propia URL); no forma parte de la API.
        return not record.name.startswith(("httpx", "httpcore"))


def test_searched_name_does_not_reach_the_api_logs(api: TestClient, tadmin: Engine) -> None:
    insert_work_order(tadmin, site_for(tadmin, "Reconocible Apellidez"))
    sign_in_as(api, tadmin, MANAGER)
    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    handler.setFormatter(JsonFormatter())
    handler.addFilter(_ApiLogsOnly())
    root = logging.getLogger()
    level = root.level
    root.addHandler(handler)
    root.setLevel(logging.DEBUG)
    try:
        assert api.get(PATH, params={"customer": "Apellidez"}).status_code == 200
        assert api.get(PATH, params={"customer": "Apellidez\x00"}).status_code == 422
        assert api.get(PATH, params={"customer": "Apellidez" * 20}).status_code == 422
    finally:
        root.removeHandler(handler)
        root.setLevel(level)
    logs = stream.getvalue()
    assert '"path": "/api/v1/work-orders"' in logs  # el log de acceso sí se ha capturado
    assert "apellidez" not in logs.lower()


def test_openapi_documents_the_new_filters(api: TestClient) -> None:
    operation = api.get("/openapi.json").json()["paths"][PATH]["get"]
    params = {p["name"]: p for p in operation["parameters"] if p["in"] == "query"}
    assert set(params) == {"status", "number", "customer", "technician_id", "limit", "offset"}
    schemas = {}
    for name in FILTERS:
        assert params[name]["required"] is False
        assert params[name]["description"]
        schemas[name] = next(s for s in params[name]["schema"]["anyOf"] if s.get("type") != "null")
    assert schemas["number"]["pattern"] == "^[0-9a-fA-F]{1,8}$"
    assert (schemas["customer"]["minLength"], schemas["customer"]["maxLength"]) == (2, 100)
    assert schemas["technician_id"]["format"] == "uuid"
