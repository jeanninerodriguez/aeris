"""Aislamiento entre empresas por HTTP: app de prueba con endpoints sobre rls_probe.

Token simulado `Bearer test.<valor>`, sustituyendo el verificador real con dependency_overrides.
"""

import uuid
from collections.abc import Iterator

import pytest
from fastapi import FastAPI, HTTPException, Request
from fastapi.testclient import TestClient
from pydantic import BaseModel
from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from aeris.db import get_session_factory
from aeris.errors import register_error_handlers
from aeris.tenancy import TenantSession, verify_token_tenant
from tests.conftest import MigratedDb

TA = "00000000-0000-0000-0000-0000000000c1"
TB = "00000000-0000-0000-0000-0000000000c2"
SEED = {TA: "semilla A", TB: "semilla B"}


class Note(BaseModel):
    note: str


def fake_verifier(request: Request) -> str:
    header = request.headers.get("authorization", "")
    if not header.startswith("Bearer test."):
        raise HTTPException(status_code=401, detail="No autenticado.")
    return header.removeprefix("Bearer test.")


def build_app(factory: sessionmaker[Session]) -> FastAPI:
    app = FastAPI()
    register_error_handlers(app)

    @app.post("/probes", status_code=201)
    def create(body: Note, session: TenantSession) -> dict[str, str]:
        # El tenant_id del INSERT sale de la sesión, nunca de la petición.
        row = session.execute(
            text(
                "INSERT INTO rls_probe (tenant_id, note) VALUES (app_tenant_id(), :n) RETURNING id"
            ),
            {"n": body.note},
        ).scalar_one()
        session.commit()
        return {"id": str(row)}

    @app.get("/probes")
    def list_(session: TenantSession) -> list[dict[str, str]]:
        rows = session.execute(text("SELECT id, note FROM rls_probe ORDER BY note")).all()
        return [{"id": str(r.id), "note": r.note} for r in rows]

    @app.patch("/probes/{probe_id}")
    def patch(probe_id: uuid.UUID, body: Note, session: TenantSession) -> dict[str, str]:
        updated = session.execute(
            text("UPDATE rls_probe SET note = :n WHERE id = :i"), {"n": body.note, "i": probe_id}
        ).rowcount
        if updated == 0:
            raise HTTPException(status_code=404, detail="No encontrado.")
        session.commit()
        return {"id": str(probe_id)}

    @app.post("/probes/no-commit", status_code=201)
    def no_commit(body: Note, session: TenantSession) -> dict[str, str]:
        session.execute(
            text("INSERT INTO rls_probe (tenant_id, note) VALUES (app_tenant_id(), :n)"),
            {"n": body.note},
        )
        return {"status": "sin commit"}

    @app.post("/probes/boom")
    def boom(body: Note, session: TenantSession) -> None:
        session.execute(
            text("INSERT INTO rls_probe (tenant_id, note) VALUES (app_tenant_id(), :n)"),
            {"n": body.note},
        )
        raise RuntimeError("fallo simulado")

    app.dependency_overrides[verify_token_tenant] = fake_verifier
    app.dependency_overrides[get_session_factory] = lambda: factory
    return app


def auth(tenant: str) -> dict[str, str]:
    return {"Authorization": f"Bearer test.{tenant}"}


@pytest.fixture(scope="module")
def seeded(migrated_db: MigratedDb) -> MigratedDb:
    engine = create_engine(migrated_db.owner_url)
    for tenant in (TA, TB):
        with engine.begin() as conn:
            conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": tenant})
            conn.execute(
                text("INSERT INTO tenant (id, name, tax_id) VALUES (:t, 'E', :tax)"),
                {"t": tenant, "tax": f"TAX-{tenant[-1]}"},
            )
            conn.execute(
                text("INSERT INTO rls_probe (tenant_id, note) VALUES (:t, :n)"),
                {"t": tenant, "n": SEED[tenant]},
            )
    engine.dispose()
    return migrated_db


@pytest.fixture
def engine(seeded: MigratedDb) -> Iterator[Engine]:
    # Pool de tamaño 1: toda petición reutiliza la misma conexión física.
    eng = create_engine(seeded.app_url, pool_size=1, max_overflow=0)
    yield eng
    eng.dispose()


@pytest.fixture
def checkouts(engine: Engine) -> list[int]:
    counter: list[int] = []
    event.listen(engine, "checkout", lambda *_: counter.append(1))
    return counter


@pytest.fixture
def client(engine: Engine) -> Iterator[TestClient]:
    app = build_app(sessionmaker(bind=engine, autoflush=False, expire_on_commit=False))
    with TestClient(app, raise_server_exceptions=False) as c:
        yield c


def notes(client: TestClient, tenant: str) -> list[str]:
    response = client.get("/probes", headers=auth(tenant))
    assert response.status_code == 200
    return [item["note"] for item in response.json()]


def test_each_tenant_lists_only_its_own(client: TestClient) -> None:
    assert "semilla A" in notes(client, TA)
    assert "semilla B" not in notes(client, TA)
    assert "semilla B" in notes(client, TB)
    assert "semilla A" not in notes(client, TB)


def test_tenant_id_in_body_query_and_header_is_ignored(client: TestClient) -> None:
    response = client.post(
        f"/probes?tenant_id={TB}",
        json={"note": "de A", "tenant_id": TB},
        headers={**auth(TA), "X-Tenant-Id": TB, "Tenant-Id": TB},
    )
    assert response.status_code == 201
    assert "de A" in notes(client, TA)
    assert "de A" not in notes(client, TB)


def test_patch_on_other_tenant_row_is_404_and_does_not_change(client: TestClient) -> None:
    b_id = client.get("/probes", headers=auth(TB)).json()[0]["id"]
    response = client.patch(f"/probes/{b_id}", json={"note": "hack"}, headers=auth(TA))
    assert response.status_code == 404
    assert "hack" not in notes(client, TB)
    ok = client.patch(f"/probes/{b_id}", json={"note": "semilla B"}, headers=auth(TB))
    assert ok.status_code == 200


def test_missing_token_is_401(client: TestClient) -> None:
    assert client.get("/probes").status_code == 401


def test_non_uuid_token_value_is_401_and_opens_no_transaction(
    client: TestClient, checkouts: list[int]
) -> None:
    for value in ("no-es-uuid", "", "1; DROP TABLE rls_probe"):
        response = client.get("/probes", headers=auth(value))
        assert response.status_code == 401, value
        assert response.json()["error"]["code"] == "unauthorized"
    assert checkouts == []


def test_default_verifier_in_production_rejects_everything(engine: Engine) -> None:
    app = build_app(sessionmaker(bind=engine))
    del app.dependency_overrides[verify_token_tenant]
    with TestClient(app) as c:
        assert c.get("/probes", headers=auth(TA)).status_code == 401


def test_consecutive_requests_of_different_tenants_do_not_leak(client: TestClient) -> None:
    for _ in range(3):
        assert "semilla B" not in notes(client, TA)
        assert "semilla A" not in notes(client, TB)


def test_error_500_does_not_leak_tenant_to_next_request(
    client: TestClient, checkouts: list[int]
) -> None:
    response = client.post("/probes/boom", json={"note": "fantasma"}, headers=auth(TA))
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "internal_error"
    assert "fallo simulado" not in response.text
    assert "semilla B" in notes(client, TB)
    assert "semilla A" not in notes(client, TB)
    assert "fantasma" not in notes(client, TA)
    assert len(checkouts) == 4  # la misma conexión del pool, reutilizada


def test_commit_policy_rolls_back_without_explicit_commit(client: TestClient) -> None:
    response = client.post("/probes/no-commit", json={"note": "volátil"}, headers=auth(TA))
    assert response.status_code == 201
    assert "volátil" not in notes(client, TA)


def test_explicit_commit_persists(client: TestClient) -> None:
    client.post("/probes", json={"note": "persistente"}, headers=auth(TB))
    assert "persistente" in notes(client, TB)
    assert "persistente" not in notes(client, TA)


def test_login_lookup_hardening(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    with engine.connect() as c:
        row = c.execute(
            text(
                "SELECT prosecdef, pg_get_userbyid(proowner), proconfig, "
                "has_function_privilege('public', oid, 'EXECUTE') "
                "FROM pg_proc WHERE proname = 'login_lookup'"
            )
        ).one()
    engine.dispose()
    secdef, owner, config, public_exec = row
    assert secdef is True
    assert owner == "aeris_auth"
    assert "search_path=pg_catalog, pg_temp" in config
    assert public_exec is False


def test_email_is_globally_unique_ignoring_case(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.owner_url)
    sql = (
        "INSERT INTO app_user (tenant_id, name, email, roles, language, pressure_unit) "
        "VALUES (:t, 'U', :e, ARRAY['admin'], 'es', 'bar')"
    )
    with engine.begin() as conn:
        conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TA})
        conn.execute(text(sql), {"t": TA, "e": "Ana@A.test"})
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TB})
        conn.execute(text(sql), {"t": TB, "e": "ana@a.TEST"})
    engine.dispose()
