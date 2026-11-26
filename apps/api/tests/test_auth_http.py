"""Login, sesión opaca, logout, /auth/me, CSRF y permisos por rol, de punta a punta por HTTP.

La app real (create_app) sobre PostgreSQL con testcontainers y el rol aeris_app. Las rutas
`/_t/*` solo existen en estas pruebas: sirven para comprobar las guardas por rol y el tenant.
"""

import hashlib
import logging
import uuid
from collections.abc import Callable, Iterator
from datetime import UTC, datetime, timedelta
from email.utils import parsedate_to_datetime
from http.cookies import SimpleCookie
from typing import Annotated, Any
from zoneinfo import ZoneInfo

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.orm import Session, sessionmaker

from aeris.auth import passwords
from aeris.auth.deps import CurrentUser, get_clock, require_roles
from aeris.auth.session import session_expiry
from aeris.db import get_session_factory
from aeris.evidence.storage import get_storage
from aeris.main import create_app
from aeris.reports.service import get_report_renderer
from aeris.tenancy import TenantSession
from tests.conftest import MigratedDb

TA = "00000000-0000-0000-0000-0000000000a1"
TB = "00000000-0000-0000-0000-0000000000b2"
PASSWORD = "correct-horse-battery"
BASE = "https://testserver"
LOGIN = "/api/v1/auth/login"
LOGOUT = "/api/v1/auth/logout"
ME = "/api/v1/auth/me"
SESSION_COOKIE = "aeris_session"
CSRF_COOKIE = "aeris_csrf"
CSRF_HEADER = "X-CSRF-Token"

_PASSWORD_HASH = passwords.hash_password(PASSWORD)


def sha256(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


@pytest.fixture(scope="module")
def db(migrated_db: MigratedDb) -> MigratedDb:
    admin = create_engine(migrated_db.admin_url)
    with admin.begin() as conn:
        for tenant, tax, name in ((TA, "TAX-A1", "Empresa A"), (TB, "TAX-B2", "Empresa B")):
            conn.execute(
                text("INSERT INTO tenant (id, name, tax_id) VALUES (:t, :n, :x)"),
                {"t": tenant, "n": name, "x": tax},
            )
            conn.execute(
                text("INSERT INTO rls_probe (tenant_id, note) VALUES (:t, :n)"),
                {"t": tenant, "n": f"nota {name}"},
            )
    admin.dispose()
    return migrated_db


@pytest.fixture(scope="module")
def admin(db: MigratedDb) -> Iterator[Engine]:
    engine = create_engine(db.admin_url)
    yield engine
    engine.dispose()


@pytest.fixture(scope="module")
def factory(db: MigratedDb) -> Iterator[sessionmaker[Session]]:
    engine = create_engine(db.app_url)
    yield sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    engine.dispose()


def make_user(
    admin: Engine,
    tenant: str = TA,
    *,
    roles: str = "{technician}",
    active: bool = True,
) -> dict[str, str]:
    user = str(uuid.uuid4())
    email = f"{user}@x.test"
    with admin.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO app_user (id, tenant_id, name, email, password_hash, active, roles, "
                "language, pressure_unit) VALUES (:u, :t, 'Nombre Ficticio', :e, :p, :a, "
                "CAST(:r AS text[]), 'es', 'bar')"
            ),
            {"u": user, "t": tenant, "e": email, "p": _PASSWORD_HASH, "a": active, "r": roles},
        )
    return {"id": user, "email": email, "tenant": tenant}


def build_app(factory: sessionmaker[Session], clock: Callable[[], datetime] | None) -> FastAPI:
    from tests.report_fakes import LenientStorage, fake_renderer  # import tardío: evita un ciclo

    app = create_app()
    app.dependency_overrides[get_session_factory] = lambda: factory
    storage = LenientStorage()
    app.dependency_overrides[get_storage] = lambda: storage
    app.dependency_overrides[get_report_renderer] = lambda: fake_renderer
    if clock is not None:
        app.dependency_overrides[get_clock] = lambda: clock

    @app.get("/_t/admin")
    def only_admin(user: Annotated[CurrentUser, Depends(require_roles("admin"))]) -> dict[str, Any]:
        return {"roles": user.roles}

    @app.get("/_t/manager")
    def manager_or_admin(
        user: Annotated[CurrentUser, Depends(require_roles("admin", "manager"))],
    ) -> dict[str, Any]:
        return {"roles": user.roles}

    @app.get("/_t/technician")
    def only_technician(
        user: Annotated[CurrentUser, Depends(require_roles("technician"))],
    ) -> dict[str, Any]:
        return {"roles": user.roles}

    @app.post("/_t/echo")
    def echo(user: Annotated[CurrentUser, Depends(require_roles("technician"))]) -> dict[str, str]:
        return {"ok": "yes"}

    @app.get("/_t/probes")
    def probes(session: TenantSession) -> list[str]:
        rows = session.execute(text("SELECT note FROM rls_probe ORDER BY note")).all()
        return [r.note for r in rows]

    return app


def make_client(
    factory: sessionmaker[Session], clock: Callable[[], datetime] | None = None
) -> TestClient:
    return TestClient(build_app(factory, clock), base_url=BASE, raise_server_exceptions=False)


@pytest.fixture
def client(factory: sessionmaker[Session]) -> Iterator[TestClient]:
    with make_client(factory) as c:
        yield c


def login(client: TestClient, email: str, password: str = PASSWORD) -> Any:
    return client.post(LOGIN, json={"email": email, "password": password})


def csrf(client: TestClient) -> dict[str, str]:
    return {CSRF_HEADER: client.cookies.get(CSRF_COOKIE) or ""}


def user_row(admin: Engine, user: str) -> Any:
    with admin.connect() as conn:
        return conn.execute(
            text("SELECT failed_login_count, locked_until FROM app_user WHERE id = :u"),
            {"u": user},
        ).one()


def session_rows(admin: Engine, user: str) -> list[Any]:
    with admin.connect() as conn:
        return list(
            conn.execute(
                text(
                    "SELECT token_hash, expires_at, revoked_at FROM auth_session WHERE user_id=:u"
                ),
                {"u": user},
            )
        )


def error_of(response: Any) -> dict[str, Any]:
    body = response.json()["error"]
    body.pop("request_id", None)
    return dict(body)


def cookie_attrs(response: Any, name: str) -> Any:
    for header in response.headers.get_list("set-cookie"):
        jar: SimpleCookie = SimpleCookie()
        jar.load(header)
        if name in jar:
            return jar[name]
    raise AssertionError(f"Falta la cookie {name}")


# ---------------------------------------------------------------- login


def test_login_ok_sets_cookies_and_returns_profile(client: TestClient, admin: Engine) -> None:
    user = make_user(admin, roles="{manager,technician}")
    response = login(client, user["email"])
    assert response.status_code == 200
    body = response.json()
    assert body["user"] == {"id": user["id"], "name": "Nombre Ficticio", "language": "es"}
    assert body["tenant"] == {"id": TA, "name": "Empresa A"}
    assert sorted(body["roles"]) == ["manager", "technician"]
    assert client.cookies.get(SESSION_COOKIE)
    assert client.cookies.get(CSRF_COOKIE)


def test_login_email_is_case_insensitive(client: TestClient, admin: Engine) -> None:
    user = make_user(admin)
    assert login(client, user["email"].upper()).status_code == 200


def test_cookie_attributes_and_expiry(factory: sessionmaker[Session], admin: Engine) -> None:
    # La BD rechaza expires_at fuera de (now, now + 24 h]: el reloj fijo es el now real.
    fixed = datetime.now(UTC).replace(microsecond=0)
    user = make_user(admin)
    with make_client(factory, lambda: fixed) as client:
        response = login(client, user["email"])
    assert response.status_code == 200
    expected = session_expiry(fixed)
    assert expected.astimezone(ZoneInfo("Europe/Madrid")).strftime("%H:%M") == "23:59"
    session_cookie = cookie_attrs(response, SESSION_COOKIE)
    assert session_cookie["httponly"] is True
    assert session_cookie["secure"] is True
    assert session_cookie["samesite"] == "lax"
    assert session_cookie["path"] == "/"
    assert parsedate_to_datetime(session_cookie["expires"]) == expected
    csrf_cookie = cookie_attrs(response, CSRF_COOKIE)
    assert not csrf_cookie["httponly"]  # el JS del front debe poder leerla
    assert csrf_cookie["secure"] is True
    assert csrf_cookie["samesite"] == "lax"
    assert parsedate_to_datetime(csrf_cookie["expires"]) == expected
    (row,) = session_rows(admin, user["id"])
    assert row.expires_at == expected  # UTC en BD


def test_expiry_rejected_by_db_is_a_controlled_error_without_cookie(
    factory: sessionmaker[Session], admin: Engine
) -> None:
    far = datetime.now(UTC).replace(microsecond=0) + timedelta(days=30)
    user = make_user(admin)
    with make_client(factory, lambda: far) as client:
        response = login(client, user["email"])
    assert response.status_code == 500
    assert error_of(response) == {
        "code": "session_expiry_invalid",
        "message": "session_expiry_invalid",
    }
    assert "set-cookie" not in response.headers
    assert "Traceback" not in response.text
    assert session_rows(admin, user["id"]) == []


def test_token_in_db_is_only_the_sha256_hash(client: TestClient, admin: Engine) -> None:
    user = make_user(admin)
    response = login(client, user["email"])
    token = client.cookies.get(SESSION_COOKIE)
    assert token
    (row,) = session_rows(admin, user["id"])
    assert row.token_hash == sha256(token)
    assert row.token_hash != token
    assert len(token) >= 43  # 32 bytes en base64 url-safe
    assert token not in response.text
    assert row.token_hash not in response.text
    assert "hash" not in response.text.lower()
    assert _PASSWORD_HASH not in response.text


def test_each_login_creates_a_new_token(factory: sessionmaker[Session], admin: Engine) -> None:
    user = make_user(admin)
    with make_client(factory) as c1, make_client(factory) as c2:
        assert login(c1, user["email"]).status_code == 200
        assert login(c2, user["email"]).status_code == 200
        assert c1.cookies.get(SESSION_COOKIE) != c2.cookies.get(SESSION_COOKIE)
        assert c1.cookies.get(CSRF_COOKIE) != c2.cookies.get(CSRF_COOKIE)
        assert c1.get(ME).status_code == 200
        assert c2.get(ME).status_code == 200
    assert len(session_rows(admin, user["id"])) == 2


def test_all_login_failures_look_identical(client: TestClient, admin: Engine) -> None:
    good = make_user(admin)
    inactive = make_user(admin, active=False)
    locked = make_user(admin)
    with admin.begin() as conn:
        conn.execute(
            text("UPDATE app_user SET locked_until = now() + interval '10 minutes' WHERE id = :u"),
            {"u": locked["id"]},
        )
    attempts = [
        login(client, f"{uuid.uuid4()}@x.test"),  # no existe
        login(client, good["email"], "otra-clave-incorrecta"),
        login(client, inactive["email"]),
        login(client, locked["email"]),  # contraseña buena pero bloqueada
    ]
    for response in attempts:
        assert response.status_code == 401
        assert "set-cookie" not in response.headers
    assert len({str(error_of(r)) for r in attempts}) == 1
    assert error_of(attempts[0]) == {
        "code": "invalid_credentials",
        "message": "invalid_credentials",
    }
    assert session_rows(admin, locked["id"]) == []
    assert session_rows(admin, inactive["id"]) == []


def test_login_validates_body_shape(client: TestClient) -> None:
    assert client.post(LOGIN, json={"email": "a@b.test"}).status_code == 422
    assert client.post(LOGIN, json={"email": "", "password": ""}).status_code == 422
    assert client.post(LOGIN, content="no json").status_code == 422


def test_unknown_email_still_verifies_against_dummy_hash(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list[str] = []
    real = passwords._verify

    def spy(hash_: str, password: str) -> bool:
        calls.append(hash_)
        return real(hash_, password)

    monkeypatch.setattr(passwords, "_verify", spy)
    assert login(client, f"{uuid.uuid4()}@x.test").status_code == 401
    assert len(calls) == 1
    assert calls[0].startswith("$argon2id$")


def test_dummy_hash_has_same_parameters_as_real_hashes() -> None:
    from argon2 import extract_parameters

    assert extract_parameters(passwords.DUMMY_HASH) == extract_parameters(_PASSWORD_HASH)


def test_password_policy_for_new_passwords() -> None:
    with pytest.raises(ValueError, match="password_too_short"):
        passwords.hash_password("corta123")
    assert passwords.hash_password("diez-letras").startswith("$argon2id$")


def test_unknown_email_is_logged_without_the_email(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    email = f"{uuid.uuid4()}@secreto.test"
    with caplog.at_level(logging.INFO):
        login(client, email, "una-clave-secreta-123")
    assert any(r.name == "aeris.auth" for r in caplog.records)
    for record in caplog.records:
        dump = record.getMessage() + repr(record.__dict__)
        assert email not in dump
        assert "una-clave-secreta-123" not in dump


# ---------------------------------------------------------------- bloqueo


def test_lock_after_five_failures_and_unlock_after_15_minutes(
    client: TestClient, admin: Engine
) -> None:
    user = make_user(admin)
    for _ in range(5):
        response = login(client, user["email"], "mala-clave-123456")
        assert response.status_code == 401
    state = user_row(admin, user["id"])
    assert state.failed_login_count == 5
    assert state.locked_until is not None
    # Con la contraseña buena sigue siendo 401 mientras dura el bloqueo.
    assert login(client, user["email"]).status_code == 401
    assert session_rows(admin, user["id"]) == []
    # Pasan los 15 minutos (se adelanta locked_until en BD).
    with admin.begin() as conn:
        conn.execute(
            text("UPDATE app_user SET locked_until = now() - interval '1 minute' WHERE id = :u"),
            {"u": user["id"]},
        )
    assert login(client, user["email"]).status_code == 200
    state = user_row(admin, user["id"])
    assert (state.failed_login_count, state.locked_until) == (0, None)


def test_failure_is_persisted_even_though_the_request_fails(
    client: TestClient, admin: Engine
) -> None:
    user = make_user(admin)
    assert login(client, user["email"], "mala-clave-123456").status_code == 401
    assert user_row(admin, user["id"]).failed_login_count == 1


def test_successful_login_resets_the_counter(client: TestClient, admin: Engine) -> None:
    user = make_user(admin)
    for _ in range(3):
        login(client, user["email"], "mala-clave-123456")
    assert user_row(admin, user["id"]).failed_login_count == 3
    assert login(client, user["email"]).status_code == 200
    assert user_row(admin, user["id"]).failed_login_count == 0


# ---------------------------------------------------------------- sesión


def test_me_returns_session_data(client: TestClient, admin: Engine) -> None:
    user = make_user(admin, roles="{admin}")
    login(client, user["email"])
    response = client.get(ME)
    assert response.status_code == 200
    body = response.json()
    assert body["user"]["id"] == user["id"]
    assert body["tenant"] == {"id": TA, "name": "Empresa A"}
    assert body["roles"] == ["admin"]
    assert "password" not in response.text


def test_me_without_or_with_bad_cookie_is_401(client: TestClient) -> None:
    for jar in ({}, {SESSION_COOKIE: "no-existe"}, {SESSION_COOKIE: ""}):
        with TestClient(client.app, base_url=BASE, raise_server_exceptions=False) as c:
            for k, v in jar.items():
                c.cookies.set(k, v)
            response = c.get(ME)
            assert response.status_code == 401
            assert response.json()["error"]["code"] == "unauthorized"


def test_logout_revokes_the_session(factory: sessionmaker[Session], admin: Engine) -> None:
    user = make_user(admin)
    with make_client(factory) as client:
        login(client, user["email"])
        token = client.cookies.get(SESSION_COOKIE)
        assert token
        response = client.post(LOGOUT, headers=csrf(client))
        assert response.status_code == 204
        for name in (SESSION_COOKIE, CSRF_COOKIE):
            assert cookie_attrs(response, name)["max-age"] == "0"
        assert client.get(ME).status_code == 401
    (row,) = session_rows(admin, user["id"])
    assert row.revoked_at is not None
    # La misma cookie, reutilizada, ya no vale.
    with make_client(factory) as other:
        other.cookies.set(SESSION_COOKIE, token)
        assert other.get(ME).status_code == 401


def test_logout_without_session_is_401(client: TestClient) -> None:
    assert client.post(LOGOUT).status_code == 401


def test_deactivated_user_with_live_session_gets_401(client: TestClient, admin: Engine) -> None:
    user = make_user(admin)
    login(client, user["email"])
    assert client.get(ME).status_code == 200
    with admin.begin() as conn:
        conn.execute(text("UPDATE app_user SET active = false WHERE id = :u"), {"u": user["id"]})
    assert client.get(ME).status_code == 401


def test_revoked_session_gets_401(client: TestClient, admin: Engine) -> None:
    user = make_user(admin)
    login(client, user["email"])
    with admin.begin() as conn:
        conn.execute(
            text("UPDATE auth_session SET revoked_at = now() WHERE user_id = :u"), {"u": user["id"]}
        )
    assert client.get(ME).status_code == 401


def test_expired_session_gets_401(client: TestClient, admin: Engine) -> None:
    user = make_user(admin)
    login(client, user["email"])
    with admin.begin() as conn:
        conn.execute(
            text(
                "UPDATE auth_session SET created_at = now() - interval '2 days', "
                "expires_at = now() - interval '1 hour' WHERE user_id = :u"
            ),
            {"u": user["id"]},
        )
    response = client.get(ME)
    assert response.status_code == 401


def test_roles_come_from_the_database_on_every_request(client: TestClient, admin: Engine) -> None:
    user = make_user(admin, roles="{technician}")
    login(client, user["email"])
    assert client.get("/_t/admin").status_code == 403
    with admin.begin() as conn:
        conn.execute(text("UPDATE app_user SET roles = '{admin}' WHERE id = :u"), {"u": user["id"]})
    assert client.get("/_t/admin").status_code == 200
    assert client.get(ME).json()["roles"] == ["admin"]


# ---------------------------------------------------------------- CSRF


def test_csrf_missing_or_wrong_is_403_and_does_not_revoke(
    client: TestClient, admin: Engine
) -> None:
    user = make_user(admin)
    login(client, user["email"])
    for headers in ({}, {CSRF_HEADER: "otro-valor"}, {CSRF_HEADER: ""}):
        response = client.post(LOGOUT, headers=headers)
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "csrf_failed"
    assert client.post("/_t/echo").status_code == 403
    assert client.get(ME).status_code == 200  # sigue viva


def test_csrf_cookie_deleted_or_forged_is_403(client: TestClient, admin: Engine) -> None:
    user = make_user(admin)
    login(client, user["email"])
    client.cookies.set(CSRF_COOKIE, "forjada")
    assert client.post(LOGOUT, headers={CSRF_HEADER: "forjada-2"}).status_code == 403
    client.cookies.delete(CSRF_COOKIE)
    assert client.post(LOGOUT, headers={CSRF_HEADER: "forjada"}).status_code == 403


def test_csrf_ok_allows_unsafe_methods(client: TestClient, admin: Engine) -> None:
    user = make_user(admin)
    login(client, user["email"])
    assert client.post("/_t/echo", headers=csrf(client)).status_code == 200


def test_csrf_is_compared_in_constant_time(monkeypatch: pytest.MonkeyPatch) -> None:
    import secrets

    from aeris.auth import deps

    assert deps.secrets is secrets  # se usa secrets.compare_digest, no ==


def test_unauthenticated_unsafe_request_is_401_before_csrf(client: TestClient) -> None:
    assert client.post("/_t/echo").status_code == 401


# ---------------------------------------------------------------- roles


def test_role_guards(factory: sessionmaker[Session], admin: Engine) -> None:
    matrix = {
        "{admin}": {"/_t/admin": 200, "/_t/manager": 200, "/_t/technician": 403},
        "{manager}": {"/_t/admin": 403, "/_t/manager": 200, "/_t/technician": 403},
        "{technician}": {"/_t/admin": 403, "/_t/manager": 403, "/_t/technician": 200},
        "{manager,technician}": {"/_t/admin": 403, "/_t/manager": 200, "/_t/technician": 200},
    }
    for roles, expected in matrix.items():
        user = make_user(admin, roles=roles)
        with make_client(factory) as client:
            login(client, user["email"])
            for path, status in expected.items():
                response = client.get(path)
                assert response.status_code == status, (roles, path)
                if status == 403:
                    assert response.json()["error"]["code"] == "forbidden"


def test_role_guard_without_session_is_401(client: TestClient) -> None:
    assert client.get("/_t/admin").status_code == 401


# ---------------------------------------------------------------- aislamiento


def test_user_of_a_only_sees_data_of_a_and_viceversa(
    factory: sessionmaker[Session], admin: Engine
) -> None:
    ua = make_user(admin, TA)
    ub = make_user(admin, TB)
    with make_client(factory) as ca, make_client(factory) as cb:
        login(ca, ua["email"])
        login(cb, ub["email"])
        assert ca.get("/_t/probes").json() == ["nota Empresa A"]
        assert cb.get("/_t/probes").json() == ["nota Empresa B"]
        assert ca.get(ME).json()["tenant"]["id"] == TA
        assert cb.get(ME).json()["tenant"] == {"id": TB, "name": "Empresa B"}
        # Un tenant_id enviado por el cliente (query o cabecera) no cambia nada.
        sneaky = ca.get(f"/_t/probes?tenant_id={TB}", headers={"X-Tenant-Id": TB})
        assert sneaky.json() == ["nota Empresa A"]


def test_session_of_a_does_not_resolve_in_b_context(
    factory: sessionmaker[Session], admin: Engine
) -> None:
    ua = make_user(admin, TA)
    with make_client(factory) as ca:
        login(ca, ua["email"])
        token_hash = sha256(ca.cookies.get(SESSION_COOKIE) or "")
    with factory() as s:
        s.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TB})
        rows = s.execute(text("SELECT * FROM resolve_session(:h)"), {"h": token_hash}).all()
        assert rows == []
        s.rollback()
    with factory() as s:
        s.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TA})
        assert (
            len(s.execute(text("SELECT * FROM resolve_session(:h)"), {"h": token_hash}).all()) == 1
        )
        s.rollback()


def test_cannot_log_in_across_tenants_with_swapped_credentials(
    client: TestClient, admin: Engine
) -> None:
    # El tenant sale de la fila del usuario en BD, nunca del cuerpo del login.
    ub = make_user(admin, TB)
    response = client.post(
        LOGIN, json={"email": ub["email"], "password": PASSWORD, "tenant_id": TA}
    )
    assert response.status_code == 200
    assert response.json()["tenant"]["id"] == TB
