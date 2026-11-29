"""GET /api/v1/customers: filtros `q` (nombre o NIF) y `type`."""

import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.orm import Session, sessionmaker

from tests.conftest import TENANT_A, TENANT_B
from tests.crud_helpers import insert_customer, sign_in
from tests.log_helpers import capture_api_logs
from tests.test_auth_http import error_of

PATH = "/api/v1/customers"


@pytest.fixture(autouse=True)
def no_customers(tadmin: Engine) -> None:
    """La BD es del módulo: cada test parte sin clientes para poder afirmar conjuntos exactos."""
    with tadmin.begin() as conn:
        conn.execute(text("TRUNCATE customer CASCADE"))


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


# ---- q: nombre


def test_q_matches_inside_the_name_ignoring_case(api: TestClient, tadmin: Engine) -> None:
    bakery = insert_customer(tadmin, name="Panadería La Espiga")
    hotel = insert_customer(tadmin, name="Hotel Miramar")
    sign_in(api, tadmin)
    for term in ("espiga", "ESPIGA", "La Esp", "Panadería La Espiga", "  espiga \t "):
        assert found(api, q=term) == {bakery}, term
    assert found(api, q="ar") == {hotel}
    assert found(api, q="no existe") == set()


@pytest.mark.parametrize(
    ("name", "term"),
    [("Peñalver Frío", "PEÑALVER"), ("CLIMATIZACIÓN ÁGUEDA", "ón águ")],
)
def test_q_case_folding_of_spanish_letters(
    api: TestClient, tadmin: Engine, name: str, term: str
) -> None:
    wanted = insert_customer(tadmin, name=name)
    insert_customer(tadmin, name="Penalver Frio Climatizacion Agueda")
    sign_in(api, tadmin)
    assert found(api, q=term) == {wanted}


def test_q_does_not_search_other_fields(api: TestClient, tadmin: Engine) -> None:
    wanted = insert_customer(tadmin, name="Cliente Uno")
    with tadmin.begin() as conn:
        conn.execute(
            text(
                "UPDATE customer SET contact_name = 'Zutano', contact_phone = '600999888', "
                "contact_email = 'zutano@example.test' WHERE id = :i"
            ),
            {"i": wanted},
        )
    sign_in(api, tadmin)
    for term in ("zutano", "600999", "example.test", "individual"):
        assert found(api, q=term) == set(), term


# ---- q: NIF


def test_q_matches_inside_the_tax_id_ignoring_case(api: TestClient, tadmin: Engine) -> None:
    company = insert_customer(tadmin, name="Empresa Uno", tax_id="B12345678", kind="company")
    person = insert_customer(tadmin, name="Persona Dos", tax_id="00000000T")
    insert_customer(tadmin, name="Sin NIF")
    sign_in(api, tadmin)
    for term in ("B12345678", "b12345678", "2345", " b123 "):
        assert found(api, q=term) == {company}, term
    for term in ("00000000t", "0T"):
        assert found(api, q=term) == {person}, term


def test_q_matches_name_or_tax_id_without_duplicates(api: TestClient, tadmin: Engine) -> None:
    by_name = insert_customer(tadmin, name="Talleres X77", tax_id=None)
    by_tax_id = insert_customer(tadmin, name="Otro Nombre", tax_id="X7700001")
    both = insert_customer(tadmin, name="Doble x77", tax_id="X7700002")
    insert_customer(tadmin, name="Ajeno", tax_id="Y1111111")
    sign_in(api, tadmin)
    assert found(api, q="x77") == {by_name, by_tax_id, both}


def test_customers_without_tax_id_are_found_by_name_only(api: TestClient, tadmin: Engine) -> None:
    without = insert_customer(tadmin, name="Vecina Anónima", tax_id=None)
    sign_in(api, tadmin)
    assert found(api, q="anónima") == {without}
    # Un NIF NULL no coincide con nada, ni con el texto «null» o «none».
    for term in ("null", "none", "%%"):
        assert found(api, q=term) == set(), term
    assert found(api) == {without}


def test_q_does_not_normalize_beyond_trimming(api: TestClient, tadmin: Engine) -> None:
    """El NIF se guarda sin espacios; `q` solo se recorta: un espacio interior no coincide."""
    insert_customer(tadmin, name="Empresa Uno", tax_id="B12345678", kind="company")
    sign_in(api, tadmin)
    assert found(api, q="B 1234") == set()


# ---- q: comodines y texto con aspecto de SQL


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
def test_q_wildcards_are_literal_text_in_the_name(
    api: TestClient, tadmin: Engine, term: str, literal: str, decoy: str
) -> None:
    wanted = insert_customer(tadmin, name=literal)
    insert_customer(tadmin, name=decoy, tax_id="B12345678")
    sign_in(api, tadmin)
    assert found(api, q=term) == {wanted}


@pytest.mark.parametrize(
    ("term", "literal", "decoy"),
    [
        ("A%1", "QA%1Z", "QAB1Z"),
        ("A_1", "QA_1Z", "QAB1Z"),
        ("A\\1", "QA\\1Z", "QA1Z"),
    ],
)
def test_q_wildcards_are_literal_text_in_the_tax_id(
    api: TestClient, tadmin: Engine, term: str, literal: str, decoy: str
) -> None:
    wanted = insert_customer(tadmin, name="Primero", tax_id=literal)
    insert_customer(tadmin, name="Segundo", tax_id=decoy)
    sign_in(api, tadmin)
    assert found(api, q=term) == {wanted}


def test_q_sql_looking_text_is_just_text(api: TestClient, tadmin: Engine) -> None:
    insert_customer(tadmin, name="Normal", tax_id="B12345678")
    sign_in(api, tadmin)
    assert found(api, q="' OR '1'='1") == set()


def test_q_length_limits_after_trimming(api: TestClient, tadmin: Engine) -> None:
    wanted = insert_customer(tadmin, name="Ñ" * 120)
    insert_customer(tadmin, name="Nombre Distinto")
    sign_in(api, tadmin)
    for term in ("ññ", "  ññ  ", "ñ" * 100, "   " + "ñ" * 100 + "   "):
        assert found(api, q=term) == {wanted}


# ---- type


def test_type_filter(api: TestClient, tadmin: Engine) -> None:
    companies = {
        insert_customer(tadmin, name=f"Empresa {n}", tax_id=f"B000000{n}", kind="company")
        for n in range(2)
    }
    person = insert_customer(tadmin, name="Persona")
    sign_in(api, tadmin)
    assert found(api, type="company") == companies
    assert found(api, type="individual") == {person}
    assert found(api) == companies | {person}


# ---- Combinaciones, total, paginación, orden y forma


def test_q_and_type_combine_with_and(api: TestClient, tadmin: Engine) -> None:
    # El OR de nombre y NIF no debe escapar del AND con el tipo.
    company_name = insert_customer(tadmin, name="Combo SA", tax_id="B1000000", kind="company")
    company_nif = insert_customer(tadmin, name="Otra SA", tax_id="COMBO001", kind="company")
    person_name = insert_customer(tadmin, name="Combo Pérez")
    person_nif = insert_customer(tadmin, name="Luis", tax_id="COMBO002")
    insert_customer(tadmin, name="Ajena SA", tax_id="B2000000", kind="company")
    insert_customer(tadmin, name="Ajeno")
    sign_in(api, tadmin)
    assert found(api, q="combo") == {company_name, company_nif, person_name, person_nif}
    assert found(api, q="combo", type="company") == {company_name, company_nif}
    assert found(api, q="combo", type="individual") == {person_name, person_nif}


@pytest.mark.parametrize(
    "params", [{"q": "paginado"}, {"type": "company"}, {"q": "paginado", "type": "company"}]
)
def test_total_pagination_and_order_follow_the_filters(
    api: TestClient, tadmin: Engine, params: dict[str, str]
) -> None:
    # Orden esperado: por nombre sin distinguir mayúsculas.
    matching = [
        insert_customer(tadmin, name=name, tax_id=f"P000000{n}", kind="company")
        for n, name in enumerate(
            ("a Paginado", "B paginado", "c PAGINADO", "D paginado", "e Paginado")
        )
    ]
    for n in range(3):
        insert_customer(tadmin, name=f"b ruido {n}")
    sign_in(api, tadmin)
    seen: list[str] = []
    for offset in (0, 2, 4):
        page = search(api, limit=2, offset=offset, **params)
        assert (page["total"], page["limit"], page["offset"]) == (5, 2, offset)
        seen += [item["id"] for item in page["items"]]
    assert seen == matching
    beyond = search(api, limit=2, offset=10, **params)
    assert (beyond["items"], beyond["total"]) == ([], 5)


def test_filtered_response_keeps_the_same_shape(api: TestClient, tadmin: Engine) -> None:
    wanted = insert_customer(tadmin, name="Forma Estable", tax_id="B9999999", kind="company")
    insert_customer(tadmin, name="Otro")
    sign_in(api, tadmin)
    unfiltered = {item["id"]: item for item in search(api, limit=100)["items"]}
    page = search(api, q="estable", type="company")
    assert page == {"items": [unfiltered[wanted]], "total": 1, "limit": 50, "offset": 0}


def test_without_matches_the_page_is_empty(api: TestClient, tadmin: Engine) -> None:
    insert_customer(tadmin)
    sign_in(api, tadmin)
    assert search(api, q="zz") == {"items": [], "total": 0, "limit": 50, "offset": 0}


# ---- Valores no válidos


@pytest.mark.parametrize(
    ("name", "value"),
    [
        ("q", ""),
        ("q", "q"),
        ("q", "   q   "),
        ("q", "      "),
        ("q", "q" * 101),
        ("q", "  " + "q" * 101 + "  "),
        ("q", "qz\x00qz"),
        ("q", "\x00"),
        ("type", ""),
        ("type", "other"),
        ("type", "Company"),
        ("type", "INDIVIDUAL"),
        ("type", " company"),
        ("type", "company "),
        ("type", "company,individual"),
        ("type", "company\x00"),
        ("type", "zzqx-valor-secreto"),
    ],
)
def test_invalid_values_are_422_without_echo(
    api: TestClient, tadmin: Engine, name: str, value: str
) -> None:
    sign_in(api, tadmin)
    response = api.get(PATH, params={name: value})
    assert response.status_code == 422, response.text
    error = error_of(response)
    assert error["code"] == "validation_error"
    assert set(error) == {"code", "message", "fields"}
    assert [field["loc"] for field in error["fields"]] == [["query", name]]
    # `company` e `individual` aparecen en el mensaje fijo de `type` como valores admitidos.
    stripped = value.strip()
    if len(stripped) > 2 and stripped.lower() not in ("company", "individual"):
        assert stripped not in response.text


# ---- Permisos


def test_filters_keep_the_permissions(api: TestClient, tadmin: Engine) -> None:
    wanted = insert_customer(tadmin, name="Permisos SL")
    params = {"q": "permisos", "type": "individual"}
    assert api.get(PATH, params=params).status_code == 401
    sign_in(api, tadmin, "{technician}")
    response = api.get(PATH, params=params)
    assert response.status_code == 403
    assert error_of(response)["code"] == "forbidden"
    for roles in ("{admin}", "{manager}", "{manager,technician}"):
        sign_in(api, tadmin, roles)
        assert found(api, **params) == {wanted}, roles


# ---- Aislamiento entre empresas (la API conecta como aeris_app)


def test_api_sessions_run_as_aeris_app(tfactory: sessionmaker[Session]) -> None:
    with tfactory() as session:
        assert session.execute(text("SELECT current_user")).scalar_one() == "aeris_app"


@pytest.mark.parametrize("roles", ["{admin}", "{manager}", "{manager,technician}"])
def test_tenant_isolation_with_every_filter(api: TestClient, tadmin: Engine, roles: str) -> None:
    # Mismo nombre y mismo NIF en las dos empresas, de los dos tipos.
    def twins(tenant: str) -> tuple[str, str]:
        company = insert_customer(
            tadmin, tenant, "Gemelos Climatización", tax_id="B55555555", kind="company"
        )
        person = insert_customer(tadmin, tenant, "Gemelos Pérez", tax_id="55555555K")
        return company, person

    company_a, person_a = twins(TENANT_A)
    company_b, person_b = twins(TENANT_B)
    only_b = insert_customer(tadmin, TENANT_B, "Exclusivo de B", tax_id="Z8888888")
    cases: list[tuple[dict[str, str], set[str], set[str]]] = [
        ({"q": "gemelos"}, {company_a, person_a}, {company_b, person_b}),
        ({"q": "55555555"}, {company_a, person_a}, {company_b, person_b}),
        ({"type": "company"}, {company_a}, {company_b}),
        ({"type": "individual"}, {person_a}, {person_b, only_b}),
        ({"q": "gemelos", "type": "company"}, {company_a}, {company_b}),
        ({"q": "55555555", "type": "individual"}, {person_a}, {person_b}),
        ({"q": "exclusivo"}, set(), {only_b}),
        ({"q": "z8888888"}, set(), {only_b}),
        ({"q": "exclusivo", "type": "individual"}, set(), {only_b}),
        ({"q": "z8888888", "type": "individual"}, set(), {only_b}),
    ]
    sign_in(api, tadmin, roles, TENANT_A)
    for params, expected_a, _ in cases:
        assert found(api, **params) == expected_a, params
        # Un tenant_id enviado por el cliente se ignora.
        assert found(api, tenant_id=TENANT_B, **params) == expected_a, params
    sign_in(api, tadmin, roles, TENANT_B)
    for params, _, expected_b in cases:
        assert found(api, **params) == expected_b, params


# ---- Logs y OpenAPI


def test_searched_text_does_not_reach_the_api_logs(api: TestClient, tadmin: Engine) -> None:
    nif = f"7{uuid.uuid4().int % 10**7:07d}Q"  # NIF ficticio de un particular
    wanted = insert_customer(tadmin, name="Reconocible Apellidez", tax_id=nif)
    sign_in(api, tadmin)
    with capture_api_logs() as stream:
        for term in (nif, "Apellidez"):
            assert found(api, q=term) == {wanted}
            for params in (
                {"q": f"{term}\x00"},
                {"q": term * 20},
                {"q": term, "type": "zzqx"},
                {"q": term, "limit": "0"},
            ):
                response = api.get(PATH, params=params)
                assert response.status_code == 422, response.text
                assert term.lower() not in response.text.lower()
        sign_in(api, tadmin, "{technician}")
        assert api.get(PATH, params={"q": nif}).status_code == 403
    logs = stream.getvalue().lower()
    assert '"path": "/api/v1/customers"' in logs  # el log de acceso sí se ha capturado
    assert nif.lower() not in logs
    assert "apellidez" not in logs


def test_openapi_documents_the_filters(api: TestClient) -> None:
    operation = api.get("/openapi.json").json()["paths"][PATH]["get"]
    params = {p["name"]: p for p in operation["parameters"] if p["in"] == "query"}
    assert set(params) == {"q", "type", "limit", "offset"}
    schemas = {}
    for name in ("q", "type"):
        assert params[name]["required"] is False
        assert params[name]["description"]
        schemas[name] = next(s for s in params[name]["schema"]["anyOf"] if s.get("type") != "null")
    assert (schemas["q"]["minLength"], schemas["q"]["maxLength"]) == (2, 100)
    assert schemas["type"]["enum"] == ["company", "individual"]
