"""scripts/seed_dev.py: datos ficticios de desarrollo, idempotente, con --reset y solo en local."""

import logging
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import URL, Engine, create_engine, text
from sqlalchemy.orm import Session, sessionmaker

import seed_dev  # scripts/ está en sys.path por conftest
from aeris import config
from aeris.auth import passwords
from aeris.config import Settings
from tests.conftest import Cluster, MigratedDb, new_database
from tests.test_auth_http import make_client

NEW = {
    "SEED_PASSWORD_ADMIN": "admin-ficticia-1",
    "SEED_PASSWORD_MANAGER": "gerente-ficticia-1",
    "SEED_PASSWORD_TECHNICIAN": "tecnico-ficticia-1",
}
OLD = {
    "SEED_PASSWORD_ADMIN": "vieja-admin-aleatoria",
    "SEED_PASSWORD_MANAGER": "vieja-gerente-aleatoria",
    "SEED_PASSWORD_TECHNICIAN": "vieja-tecnico-aleatoria",
}
ENV_NEW = {"AERIS_ENV": "local", **NEW}
ENV_OLD = {"AERIS_ENV": "local", **OLD}
LOGIN = "/api/v1/auth/login"
ME = "/api/v1/auth/me"


@pytest.fixture
def db(cluster: Cluster) -> MigratedDb:
    return new_database(cluster, migrate=True)


@pytest.fixture
def admin(db: MigratedDb) -> Iterator[Engine]:
    engine = create_engine(db.admin_url)
    yield engine
    engine.dispose()


@pytest.fixture
def client(db: MigratedDb) -> Iterator[TestClient]:
    engine = create_engine(db.app_url)
    factory = sessionmaker[Session](bind=engine, autoflush=False, expire_on_commit=False)
    with make_client(factory) as c:
        yield c
    engine.dispose()


def run(db: MigratedDb, env: dict[str, str], *args: str) -> None:
    seed_dev.main(env, url=db.owner_url, argv=list(args))


def try_login(client: TestClient, email: str, password: str) -> int:
    return int(client.post(LOGIN, json={"email": email, "password": password}).status_code)


def rows(admin: Engine) -> dict[str, Any]:
    with admin.connect() as conn:
        result = conn.execute(
            text(
                "SELECT email, password_hash, failed_login_count, locked_until, active, "
                "roles, tenant_id, name FROM app_user ORDER BY email"
            )
        ).all()
    return {r.email: r for r in result}


def lock_manager(admin: Engine) -> None:
    with admin.begin() as conn:
        conn.execute(
            text(
                "UPDATE app_user SET failed_login_count = 5, "
                "locked_until = now() + interval '10 minutes' WHERE email = 'gerente@demo-a.test'"
            )
        )


# ------------------------------------------------------------ entorno y contraseñas


@pytest.mark.parametrize("args", [[], ["--reset"]])
@pytest.mark.parametrize(
    "env_extra",
    [{}, {"AERIS_ENV": "production"}, {"AERIS_ENV": "staging"}, {"AERIS_ENV": "Local "}],
)
def test_refuses_outside_local_and_changes_nothing(
    db: MigratedDb, admin: Engine, args: list[str], env_extra: dict[str, str]
) -> None:
    with pytest.raises(SystemExit) as exc:
        run(db, {**NEW, **env_extra}, *args)
    assert exc.value.code not in (0, None)
    assert "local" in str(exc.value.code)
    assert rows(admin) == {}


def test_default_environment_is_production(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("AERIS_ENV", raising=False)
    assert Settings(_env_file=None).aeris_env == "production"  # type: ignore[call-arg]


@pytest.mark.parametrize("args", [[], ["--reset"]])
def test_requires_the_three_passwords_of_10_chars(
    db: MigratedDb, admin: Engine, args: list[str]
) -> None:
    missing = {k: v for k, v in ENV_NEW.items() if "TECH" not in k}
    with pytest.raises(SystemExit, match="SEED_PASSWORD_TECHNICIAN") as exc:
        run(db, missing, *args)
    assert exc.value.code not in (0, None)
    with pytest.raises(SystemExit, match="10"):
        run(db, {**ENV_NEW, "SEED_PASSWORD_ADMIN": "corta"}, *args)
    assert rows(admin) == {}


# ------------------------------------------------------------ creación


def test_seeds_two_tenants_and_logins_work(
    db: MigratedDb, admin: Engine, client: TestClient, capsys: pytest.CaptureFixture[str]
) -> None:
    run(db, ENV_NEW)
    out = capsys.readouterr().out
    assert "Creados: 10. Ya existían sin cambios: 0. Restablecidos: 0." in out
    assert len(rows(admin)) == 10
    for local, var in (
        ("admin", "SEED_PASSWORD_ADMIN"),
        ("gerente", "SEED_PASSWORD_MANAGER"),
        ("tecnico", "SEED_PASSWORD_TECHNICIAN"),
        ("gerente.tecnico", "SEED_PASSWORD_MANAGER"),
    ):
        for domain in ("demo-a.test", "demo-b.test"):
            email = f"{local}@{domain}"
            assert try_login(client, email, NEW[var]) == 200, email
    assert try_login(client, "admin@demo-a.test", "otra-clave-distinta") == 401
    assert try_login(client, "inactivo@demo-a.test", NEW["SEED_PASSWORD_TECHNICIAN"]) == 401


def test_roles_and_active_flags(db: MigratedDb, admin: Engine) -> None:
    run(db, ENV_NEW)
    by_tenant: dict[Any, list[Any]] = {}
    for r in rows(admin).values():
        by_tenant.setdefault(r.tenant_id, []).append((sorted(r.roles), r.active))
    assert len(by_tenant) == 2
    for items in by_tenant.values():
        assert sorted(items) == [
            (["admin"], True),
            (["manager"], True),
            (["manager", "technician"], True),
            (["technician"], False),
            (["technician"], True),
        ]


def test_passwords_are_argon2id_hashes(db: MigratedDb, admin: Engine) -> None:
    run(db, ENV_NEW)
    admin_row = rows(admin)["admin@demo-a.test"]
    assert admin_row.password_hash.startswith("$argon2id$")
    assert passwords.verify_password(admin_row.password_hash, NEW["SEED_PASSWORD_ADMIN"])


def test_rerun_without_reset_is_idempotent(db: MigratedDb, admin: Engine) -> None:
    run(db, ENV_NEW)
    before = rows(admin)
    run(db, ENV_NEW)
    assert rows(admin) == before


# ------------------------------------------------------------ ya existían


def existing_with_old_passwords(db: MigratedDb, admin: Engine) -> None:
    run(db, ENV_OLD)
    lock_manager(admin)


def test_without_reset_existing_users_are_untouched_and_message_warns(
    db: MigratedDb, admin: Engine, client: TestClient, capsys: pytest.CaptureFixture[str]
) -> None:
    existing_with_old_passwords(db, admin)
    capsys.readouterr()
    before = rows(admin)
    run(db, ENV_NEW)
    out = capsys.readouterr().out
    assert rows(admin) == before
    assert "Creados: 0. Ya existían sin cambios: 10. Restablecidos: 0." in out
    assert "--reset" in out
    assert "listos" not in out.lower()
    assert try_login(client, "admin@demo-a.test", NEW["SEED_PASSWORD_ADMIN"]) == 401
    assert try_login(client, "tecnico@demo-a.test", NEW["SEED_PASSWORD_TECHNICIAN"]) == 401


def test_reset_restores_passwords_and_unlocks(
    db: MigratedDb, admin: Engine, client: TestClient, capsys: pytest.CaptureFixture[str]
) -> None:
    existing_with_old_passwords(db, admin)
    capsys.readouterr()
    before = rows(admin)
    run(db, ENV_NEW, "--reset")
    out = capsys.readouterr().out
    assert "Creados: 0. Ya existían sin cambios: 0. Restablecidos: 10." in out
    after = rows(admin)
    for email, r in after.items():
        assert r.failed_login_count == 0
        assert r.locked_until is None
        # No cambia ni estado, ni roles, ni nombre, ni empresa.
        b = before[email]
        assert (r.active, r.roles, r.name, r.tenant_id) == (b.active, b.roles, b.name, b.tenant_id)
        assert r.password_hash != b.password_hash
    active = {"admin": "ADMIN", "gerente": "MANAGER", "tecnico": "TECHNICIAN"}
    for local, var in active.items():
        for domain in ("demo-a.test", "demo-b.test"):
            assert try_login(client, f"{local}@{domain}", NEW[f"SEED_PASSWORD_{var}"]) == 200
    assert try_login(client, "gerente.tecnico@demo-a.test", NEW["SEED_PASSWORD_MANAGER"]) == 200
    assert after["inactivo@demo-a.test"].active is False
    assert try_login(client, "inactivo@demo-a.test", NEW["SEED_PASSWORD_TECHNICIAN"]) == 401
    assert try_login(client, "admin@demo-a.test", OLD["SEED_PASSWORD_ADMIN"]) == 401


def test_reset_revokes_live_sessions_of_reset_users(
    db: MigratedDb, admin: Engine, client: TestClient
) -> None:
    existing_with_old_passwords(db, admin)
    assert try_login(client, "admin@demo-a.test", OLD["SEED_PASSWORD_ADMIN"]) == 200
    assert client.get(ME).status_code == 200
    run(db, ENV_NEW, "--reset")
    assert client.get(ME).status_code == 401
    with admin.connect() as conn:
        pending = conn.execute(
            text("SELECT count(*) FROM auth_session WHERE revoked_at IS NULL")
        ).scalar_one()
    assert pending == 0


def test_reset_only_touches_the_two_demo_domains(db: MigratedDb, admin: Engine) -> None:
    existing_with_old_passwords(db, admin)
    tenant = next(iter(rows(admin).values())).tenant_id
    foreign_hash = passwords.hash_password("clave-ajena-12345")
    with admin.begin() as conn:
        for email in ("otro@otro.test", "gerente@demo-a.test.evil.test", "x@xdemo-a.test"):
            conn.execute(
                text(
                    "INSERT INTO app_user (tenant_id, name, email, password_hash, active, roles, "
                    "language, pressure_unit, failed_login_count, locked_until) VALUES "
                    "(:t, 'Ajeno', :e, :p, true, '{technician}', 'es', 'bar', 5, "
                    "now() + interval '10 minutes')"
                ),
                {"t": tenant, "e": email, "p": foreign_hash},
            )
        conn.execute(
            text(
                "INSERT INTO auth_session (tenant_id, user_id, token_hash, expires_at) "
                "SELECT tenant_id, id, repeat('a', 64), now() + interval '1 hour' "
                "FROM app_user WHERE email = 'otro@otro.test'"
            )
        )
    run(db, ENV_NEW, "--reset")
    after = rows(admin)
    for email in ("otro@otro.test", "gerente@demo-a.test.evil.test", "x@xdemo-a.test"):
        r = after[email]
        assert r.password_hash == foreign_hash
        assert r.failed_login_count == 5
        assert r.locked_until is not None
    with admin.connect() as conn:
        revoked = conn.execute(
            text("SELECT revoked_at FROM auth_session WHERE token_hash = repeat('a', 64)")
        ).scalar_one()
    assert revoked is None


def test_reset_twice_gives_the_same_result(
    db: MigratedDb, admin: Engine, client: TestClient
) -> None:
    existing_with_old_passwords(db, admin)
    run(db, ENV_NEW, "--reset")
    run(db, ENV_NEW, "--reset")
    assert try_login(client, "gerente@demo-a.test", NEW["SEED_PASSWORD_MANAGER"]) == 200
    assert try_login(client, "admin@demo-b.test", NEW["SEED_PASSWORD_ADMIN"]) == 200
    assert len(rows(admin)) == 10


def test_reset_on_empty_db_creates_and_reports(
    db: MigratedDb, capsys: pytest.CaptureFixture[str]
) -> None:
    run(db, ENV_NEW, "--reset")
    assert "Creados: 10. Ya existían sin cambios: 0. Restablecidos: 0." in capsys.readouterr().out


# ------------------------------------------------------------ sin secretos


def test_output_and_logs_never_contain_passwords_or_hashes(
    db: MigratedDb,
    admin: Engine,
    capsys: pytest.CaptureFixture[str],
    caplog: pytest.LogCaptureFixture,
) -> None:
    with caplog.at_level(logging.DEBUG):
        run(db, ENV_OLD)
        run(db, ENV_NEW)
        run(db, ENV_NEW, "--reset")
        with pytest.raises(SystemExit) as exc:
            run(db, {**ENV_NEW, "AERIS_ENV": "staging"})
    captured = capsys.readouterr()
    hashes = [r.password_hash for r in rows(admin).values()]
    dump = captured.out + captured.err + str(exc.value.code)
    dump += "".join(r.getMessage() + repr(r.__dict__) for r in caplog.records)
    for secret in [*NEW.values(), *OLD.values(), *hashes, "$argon2"]:
        assert secret not in dump


# ------------------------------------------------------------ cliente, instalación y equipos


def demo_counts(admin: Engine) -> dict[str, list[tuple[str, int]]]:
    with admin.connect() as conn:
        return {
            table: [
                (str(r.tenant_id), r.n)
                for r in conn.execute(
                    text(f"SELECT tenant_id, count(*) AS n FROM {table} GROUP BY 1 ORDER BY 1")
                )
            ]
            for table in ("customer", "installation", "equipment")
        }


def demo_rows(admin: Engine) -> list[Any]:
    with admin.connect() as conn:
        return [
            tuple(r)
            for r in conn.execute(
                text(
                    "SELECT 'c', id::text, tenant_id::text, name, updated_at FROM customer "
                    "UNION ALL SELECT 'i', id::text, tenant_id::text, name, updated_at "
                    "FROM installation UNION ALL SELECT 'e', id::text, tenant_id::text, "
                    "coalesce(model, ''), updated_at FROM equipment ORDER BY 1, 2"
                )
            )
        ]


def test_seed_creates_one_customer_one_installation_two_equipment_per_tenant(
    db: MigratedDb, admin: Engine
) -> None:
    run(db, ENV_NEW)
    counts = demo_counts(admin)
    assert [n for _, n in counts["customer"]] == [1, 1]
    assert [n for _, n in counts["installation"]] == [1, 1]
    assert [n for _, n in counts["equipment"]] == [2, 2]
    assert len(demo_rows(admin)) == 8


def test_demo_data_is_idempotent_and_reset_does_not_touch_it(db: MigratedDb, admin: Engine) -> None:
    run(db, ENV_NEW)
    before = demo_rows(admin)
    run(db, ENV_NEW)
    assert demo_rows(admin) == before
    run(db, ENV_NEW, "--reset")
    assert demo_rows(admin) == before
    assert [n for _, n in demo_counts(admin)["equipment"]] == [2, 2]


def test_demo_data_fixed_ids_and_tenant_isolation(
    db: MigratedDb, admin: Engine, client: TestClient
) -> None:
    run(db, ENV_NEW)
    assert try_login(client, "gerente@demo-a.test", NEW["SEED_PASSWORD_MANAGER"]) == 200
    customers = client.get("/api/v1/customers").json()["items"]
    assert [c["id"] for c in customers] == ["00000000-0000-4000-8000-0000000001a1"]
    equipment = client.get("/api/v1/equipment").json()["items"]
    assert sorted(e["id"] for e in equipment) == [
        "00000000-0000-4000-8000-0000000003a1",
        "00000000-0000-4000-8000-0000000004a1",
    ]
    # Los datos de B no se ven desde A.
    assert client.get("/api/v1/customers/00000000-0000-4000-8000-0000000001b1").status_code == 404
    assert client.get("/api/v1/equipment/00000000-0000-4000-8000-0000000003b1").status_code == 404


# ------------------------------------------------------------ protección (seed_guard), sin BD

URL_SECRET = "clave-url-ficticia-secreta"
BAD_PASSWORDS = ["cambia-esto", "  CAMBIA-ESTO ", "", "   ", " " * 12]


def fake_url(host: str) -> URL:
    return URL.create(
        "postgresql+psycopg",
        username="rol_ficticio",
        password=URL_SECRET,
        host=host,
        port=1,
        database="bd_ficticia",
    )


@pytest.fixture
def engine_calls(monkeypatch: pytest.MonkeyPatch) -> list[Any]:
    """Impide conectar: create_engine anota la llamada y falla; la configuración real no se lee."""
    calls: list[Any] = []

    def no_engine(url: Any, **_: Any) -> Engine:
        calls.append(url)
        raise AssertionError("create_engine no debe llamarse")

    def no_settings() -> Settings:
        raise AssertionError("get_settings no debe llamarse")

    monkeypatch.setattr(seed_dev, "create_engine", no_engine)
    monkeypatch.setattr(config, "get_settings", no_settings)
    monkeypatch.delenv("PGHOSTADDR", raising=False)
    monkeypatch.delenv("PGSERVICE", raising=False)
    return calls


def assert_rejected(
    env: dict[str, str] | None,
    url: URL | None,
    args: list[str],
    engine_calls: list[Any],
    capsys: pytest.CaptureFixture[str],
) -> str:
    with pytest.raises(SystemExit) as exc:
        seed_dev.main(env, url=url, argv=args)
    assert exc.value.code not in (0, None)
    assert engine_calls == []
    assert exc.value.__cause__ is None
    assert exc.value.__suppress_context__ or exc.value.__context__ is None
    captured = capsys.readouterr()
    message = str(exc.value.code)
    dump = captured.out + captured.err + message
    for forbidden in (URL_SECRET, "rol_ficticio", "postgresql", "://", *NEW.values()):
        assert forbidden not in dump
    assert "cambia-esto" not in dump.casefold()
    return message


@pytest.mark.parametrize("args", [[], ["--reset"]])
@pytest.mark.parametrize("host", ["db.example.com", "127.0.0.2", "localhost,db.example.com", ""])
def test_guard_rejects_a_non_local_host(
    host: str, args: list[str], engine_calls: list[Any], capsys: pytest.CaptureFixture[str]
) -> None:
    message = assert_rejected(ENV_NEW, fake_url(host), args, engine_calls, capsys)
    assert "POSTGRES_HOST" in message


@pytest.mark.parametrize("args", [[], ["--reset"]])
@pytest.mark.parametrize("value", BAD_PASSWORDS)
@pytest.mark.parametrize("var", sorted(NEW))
def test_guard_rejects_an_invalid_password(
    var: str,
    value: str,
    args: list[str],
    engine_calls: list[Any],
    capsys: pytest.CaptureFixture[str],
) -> None:
    env = {**ENV_NEW, var: value}
    message = assert_rejected(env, fake_url("127.0.0.1"), args, engine_calls, capsys)
    assert var in message
    assert "mínimo" not in message  # el marcador y el vacío se avisan antes que la longitud


@pytest.mark.parametrize("args", [[], ["--reset"]])
@pytest.mark.parametrize("name", ["PGHOSTADDR", "PGSERVICE"])
def test_guard_reads_the_real_process_environment(
    name: str,
    args: list[str],
    monkeypatch: pytest.MonkeyPatch,
    engine_calls: list[Any],
    capsys: pytest.CaptureFixture[str],
) -> None:
    monkeypatch.setenv(name, "10.0.0.5")
    message = assert_rejected(ENV_NEW, fake_url("127.0.0.1"), args, engine_calls, capsys)
    assert name in message
    assert "10.0.0.5" not in message


def settings_for(host: str, admin_password: str) -> Settings:
    return Settings(
        _env_file=None,  # type: ignore[call-arg]
        aeris_env="local",
        postgres_host=host,
        postgres_port=1,
        postgres_db="bd_ficticia",
        aeris_owner_user="rol_ficticio",
        aeris_owner_password=URL_SECRET,
        seed_password_admin=admin_password,
        seed_password_manager=NEW["SEED_PASSWORD_MANAGER"],
        seed_password_technician=NEW["SEED_PASSWORD_TECHNICIAN"],
    )


@pytest.mark.parametrize("args", [[], ["--reset"]])
@pytest.mark.parametrize(
    ("host", "admin_password", "named"),
    [
        ("db.example.com", NEW["SEED_PASSWORD_ADMIN"], "POSTGRES_HOST"),
        ("127.0.0.1", "cambia-esto", "SEED_PASSWORD_ADMIN"),
    ],
)
def test_guard_applies_to_the_configuration_path(
    host: str,
    admin_password: str,
    named: str,
    args: list[str],
    monkeypatch: pytest.MonkeyPatch,
    engine_calls: list[Any],
    capsys: pytest.CaptureFixture[str],
) -> None:
    settings = settings_for(host, admin_password)
    monkeypatch.setattr(config, "get_settings", lambda: settings)
    assert named in assert_rejected(None, None, args, engine_calls, capsys)


@pytest.mark.parametrize("args", [[], ["--reset"]])
@pytest.mark.parametrize("host", ["localhost", "127.0.0.1", "::1", "postgres"])
def test_guard_lets_valid_data_through(
    host: str, args: list[str], monkeypatch: pytest.MonkeyPatch, engine_calls: list[Any]
) -> None:
    seeded: list[tuple[URL, dict[str, str], bool]] = []

    def fake_seed(
        url: URL, passwords: dict[str, str], *, reset: bool = False
    ) -> seed_dev.SeedResult:
        seeded.append((url, dict(passwords), reset))
        return seed_dev.SeedResult()

    monkeypatch.setattr(seed_dev, "seed", fake_seed)
    seed_dev.main(ENV_NEW, url=fake_url(host), argv=args)
    assert seeded == [(fake_url(host), NEW, bool(args))]
    assert engine_calls == []
