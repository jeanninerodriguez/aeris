"""Autenticación en la base de datos (migración 0002): sesión opaca, bloqueo y permisos.

Las funciones se ejecutan como aeris_app (como hará la API). El alta de datos y las
comprobaciones de estado usan el superusuario del contenedor de pruebas (sin RLS).
"""

import hashlib
import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.exc import DBAPIError, IntegrityError, ProgrammingError

from tests.conftest import MigratedDb

TA = "00000000-0000-0000-0000-0000000000c1"
TB = "00000000-0000-0000-0000-0000000000c2"

NEW_FUNCTIONS = {
    "record_login_failure(uuid,uuid)": "TABLE(new_failed_count integer, "
    "new_locked_until timestamp with time zone)",
    "reset_login_counter(uuid,uuid)": "void",
    "create_session(uuid,uuid,text,timestamp with time zone)": "uuid",
    "resolve_session(text)": "TABLE(user_id uuid, tenant_id uuid, roles text[], "
    "active boolean, name text, language text)",
    "revoke_session(text)": "boolean",
    "login_lookup(text)": "TABLE(id uuid, tenant_id uuid, password_hash text, active boolean)",
}


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def future(hours: int = 10) -> datetime:
    return datetime.now(UTC) + timedelta(hours=hours)


@pytest.fixture(scope="module")
def db(migrated_db: MigratedDb) -> MigratedDb:
    admin = create_engine(migrated_db.admin_url)
    with admin.begin() as conn:
        for tenant, tax in ((TA, "TAX-C1"), (TB, "TAX-C2")):
            conn.execute(
                text("INSERT INTO tenant (id, name, tax_id) VALUES (:t, 'E', :x)"),
                {"t": tenant, "x": tax},
            )
    admin.dispose()
    return migrated_db


@pytest.fixture
def admin(db: MigratedDb) -> Iterator[Engine]:
    engine = create_engine(db.admin_url)
    yield engine
    engine.dispose()


@pytest.fixture
def app(db: MigratedDb) -> Iterator[Engine]:
    engine = create_engine(db.app_url)
    yield engine
    engine.dispose()


def make_user(
    admin: Engine,
    tenant: str = TA,
    *,
    invited: bool = False,
    active: bool = True,
    roles: str = "{technician}",
) -> tuple[str, str]:
    """Crea un usuario y devuelve (id, email)."""
    user = str(uuid.uuid4())
    email = f"{user}@x.test"
    with admin.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO app_user (id, tenant_id, name, email, password_hash, active, roles, "
                "language, pressure_unit) VALUES (:u, :t, 'Nombre', :e, :p, :a, "
                "CAST(:r AS text[]), 'es', 'bar')"
            ),
            {
                "u": user,
                "t": tenant,
                "e": email,
                "p": None if invited else "hash",
                "a": active,
                "r": roles,
            },
        )
    return user, email


def user_state(admin: Engine, user: str) -> Any:
    with admin.connect() as conn:
        return conn.execute(
            text("SELECT failed_login_count, locked_until FROM app_user WHERE id = :u"),
            {"u": user},
        ).one()


def fail(app: Engine, user: str, tenant: str = TA) -> Any:
    """Un fallo de login en su propia transacción confirmada (como hará la API)."""
    with app.begin() as conn:
        return conn.execute(
            text("SELECT * FROM record_login_failure(CAST(:u AS uuid), CAST(:t AS uuid))"),
            {"u": user, "t": tenant},
        ).all()


def new_session(
    app: Engine, user: str, token: str, tenant: str = TA, expires: datetime | None = None
) -> Any:
    with app.begin() as conn:
        return conn.execute(
            text(
                "SELECT create_session(CAST(:t AS uuid), CAST(:u AS uuid), :h, "
                "CAST(:e AS timestamptz))"
            ),
            {"t": tenant, "u": user, "h": token_hash(token), "e": expires or future()},
        ).scalar_one()


def resolve(app: Engine, token: str, as_tenant: str | None = None) -> list[Any]:
    with app.begin() as conn:
        if as_tenant:
            conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": as_tenant})
        return list(
            conn.execute(text("SELECT * FROM resolve_session(:h)"), {"h": token_hash(token)})
        )


# ---------------------------------------------------------------- permisos de aeris_app


@pytest.mark.parametrize(
    "column", ["password_hash", "failed_login_count", "locked_until", "email", "tenant_id"]
)
def test_app_cannot_update_protected_user_columns(app: Engine, admin: Engine, column: str) -> None:
    user, _ = make_user(admin)
    values = {
        "password_hash": "'x'",
        "failed_login_count": "3",
        "locked_until": "now()",
        "email": "'otro@x.test'",
        "tenant_id": f"'{TA}'",
    }
    with app.connect() as conn:
        conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TA})
        with pytest.raises(ProgrammingError) as exc:
            conn.execute(text(f"UPDATE app_user SET {column} = {values[column]}"))
    assert "InsufficientPrivilege" in type(exc.value.orig).__name__
    assert user_state(admin, user).failed_login_count == 0


def test_app_can_still_update_profile_columns(app: Engine, admin: Engine) -> None:
    user, _ = make_user(admin)
    with app.begin() as conn:
        conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TA})
        n = conn.execute(
            text(
                "UPDATE app_user SET name = 'Nuevo', language = 'en', pressure_unit = 'psi', "
                "roles = ARRAY['manager'], active = false WHERE id = :u"
            ),
            {"u": user},
        ).rowcount
    assert n == 1


def test_app_cannot_insert_credentials_columns_into_app_user(app: Engine) -> None:
    for column, value in (
        ("password_hash", "'x'"),
        ("failed_login_count", "0"),
        ("locked_until", "now()"),
    ):
        with app.connect() as conn:
            conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TA})
            with pytest.raises(ProgrammingError):
                conn.execute(
                    text(
                        f"INSERT INTO app_user (tenant_id, name, email, roles, language, "
                        f"pressure_unit, {column}) VALUES (:t, 'N', 'n@x.test', "
                        f"ARRAY['admin'], 'es', 'bar', {value})"
                    ),
                    {"t": TA},
                )


def test_app_cannot_read_or_write_session_hash(app: Engine, admin: Engine) -> None:
    user, _ = make_user(admin)
    new_session(app, user, "tok-perm")
    statements = [
        "SELECT token_hash FROM auth_session",
        "SELECT * FROM auth_session",
        "SELECT id FROM auth_session WHERE token_hash = 'x'",
        "UPDATE auth_session SET revoked_at = now()",
        "UPDATE auth_session SET expires_at = now() + interval '1 year'",
        "DELETE FROM auth_session",
        "INSERT INTO auth_session (tenant_id, user_id, token_hash, expires_at) "
        f"VALUES ('{TA}', '{user}', '{'a' * 64}', now() + interval '1 hour')",
        "TRUNCATE auth_session",
    ]
    for stmt in statements:
        with app.connect() as conn:
            conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TA})
            with pytest.raises(ProgrammingError) as exc:
                conn.execute(text(stmt))
        assert "InsufficientPrivilege" in type(exc.value.orig).__name__, stmt
    with app.connect() as conn:  # las columnas sin el hash sí se pueden leer (con RLS)
        conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TA})
        rows = conn.execute(
            text("SELECT id, user_id, expires_at, revoked_at FROM auth_session")
        ).all()
    assert len(rows) >= 1


def test_app_cannot_update_or_delete_audit_log(app: Engine) -> None:
    for stmt in ("UPDATE audit_log SET action_type = 'x'", "DELETE FROM audit_log"):
        with app.connect() as conn:
            conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TA})
            with pytest.raises(ProgrammingError) as exc:
                conn.execute(text(stmt))
        assert "InsufficientPrivilege" in type(exc.value.orig).__name__, stmt


def test_app_cannot_create_temp_tables(app: Engine) -> None:
    with app.connect() as conn, pytest.raises(ProgrammingError):
        conn.execute(text("CREATE TEMP TABLE t_tmp (x int)"))


# ---------------------------------------------------------------- bloqueo de login


def test_login_failure_survives_rollback_of_callers_transaction(app: Engine, admin: Engine) -> None:
    user, _ = make_user(admin)
    caller = app.connect()
    try:
        caller.execute(text("SELECT 1"))  # transacción del llamante abierta
        fail(app, user)  # fallo en otra transacción, confirmada
        caller.rollback()
    finally:
        caller.close()
    assert user_state(admin, user).failed_login_count == 1


def test_login_failure_inside_callers_transaction_is_reverted_by_its_rollback(
    app: Engine, admin: Engine
) -> None:
    """Limita el mecanismo: la función no es autónoma; la API debe confirmarla aparte."""
    user, _ = make_user(admin)
    with app.connect() as conn:
        conn.execute(
            text("SELECT * FROM record_login_failure(CAST(:u AS uuid), CAST(:t AS uuid))"),
            {"u": user, "t": TA},
        )
        conn.rollback()
    assert user_state(admin, user).failed_login_count == 0


def test_fifth_failure_locks_for_15_minutes_and_audits_once(app: Engine, admin: Engine) -> None:
    user, _ = make_user(admin)
    for expected in (1, 2, 3, 4):
        rows = fail(app, user)
        assert [tuple(r) for r in rows] == [(expected, None)]
    rows = fail(app, user)
    assert rows[0].new_failed_count == 5
    locked = rows[0].new_locked_until
    assert locked is not None and locked.tzinfo is not None
    delta = locked - datetime.now(UTC)
    assert timedelta(minutes=14, seconds=50) < delta <= timedelta(minutes=15)
    # Bloqueado: sin cambios ni más auditoría; el lookup ya no lo devuelve.
    assert fail(app, user) == []
    state = user_state(admin, user)
    assert (state.failed_login_count, state.locked_until) == (5, locked)
    with admin.connect() as conn:
        audit = conn.execute(
            text(
                "SELECT tenant_id, user_id, entity, entity_id, action_type, delta_payload::text "
                "FROM audit_log WHERE entity_id = :u"
            ),
            {"u": user},
        ).all()
    assert len(audit) == 1
    tenant_id, user_id, entity, entity_id, action, payload = audit[0]
    assert (str(tenant_id), str(user_id), entity, str(entity_id), action) == (
        TA,
        user,
        "app_user",
        user,
        "login_locked",
    )
    assert "hash" not in payload and "password" not in payload


def test_lock_expires_then_one_failure_restarts_the_counter(app: Engine, admin: Engine) -> None:
    user, email = make_user(admin)
    for _ in range(5):
        fail(app, user)
    with admin.begin() as conn:
        conn.execute(
            text("UPDATE app_user SET locked_until = now() - interval '1 second' WHERE id = :u"),
            {"u": user},
        )
    with app.begin() as conn:
        assert len(conn.execute(text("SELECT * FROM login_lookup(:e)"), {"e": email}).all()) == 1
    rows = fail(app, user)
    assert [tuple(r) for r in rows] == [(1, None)]
    assert user_state(admin, user).locked_until is None


def test_successful_login_resets_counter_and_lock(app: Engine, admin: Engine) -> None:
    user, _ = make_user(admin)
    for _ in range(3):
        fail(app, user)
    with app.begin() as conn:
        conn.execute(
            text("SELECT reset_login_counter(CAST(:u AS uuid), CAST(:t AS uuid))"),
            {"u": user, "t": TA},
        )
    state = user_state(admin, user)
    assert (state.failed_login_count, state.locked_until) == (0, None)


def test_unavailable_accounts_look_identical_to_unknown_email(app: Engine, admin: Engine) -> None:
    locked, locked_mail = make_user(admin)
    for _ in range(5):
        fail(app, locked)
    _, inactive_mail = make_user(admin, active=False)
    invited, invited_mail = make_user(admin, invited=True)
    inactive, _ = make_user(admin, active=False)
    ok, ok_mail = make_user(admin)
    with app.begin() as conn:
        for mail in (locked_mail, inactive_mail, invited_mail, "nadie@x.test"):
            assert conn.execute(text("SELECT * FROM login_lookup(:e)"), {"e": mail}).all() == []
        row = conn.execute(text("SELECT * FROM login_lookup(upper(:e))"), {"e": ok_mail}).one()
    assert (str(row.id), str(row.tenant_id), row.password_hash, row.active) == (
        ok,
        TA,
        "hash",
        True,
    )
    # Registrar fallos de esas cuentas no cambia nada y no devuelve nada.
    assert fail(app, invited) == []
    assert fail(app, inactive) == []
    assert fail(app, str(uuid.uuid4())) == []
    assert user_state(admin, invited).failed_login_count == 0
    assert user_state(admin, inactive).failed_login_count == 0


# ---------------------------------------------------------------- sesiones


def test_create_session_stores_only_the_hash(app: Engine, admin: Engine) -> None:
    user, _ = make_user(admin)
    expires = future(5)
    session_id = new_session(app, user, "secreto-en-claro", expires=expires)
    with admin.connect() as conn:
        row = conn.execute(
            text("SELECT * FROM auth_session WHERE id = :i"), {"i": session_id}
        ).one()
        flat = conn.execute(
            text("SELECT t::text FROM auth_session t WHERE id = :i"), {"i": session_id}
        ).scalar_one()
        types = dict(
            conn.execute(
                text(
                    "SELECT column_name, data_type FROM information_schema.columns "
                    "WHERE table_name = 'auth_session'"
                )
            ).all()
        )
    assert row.token_hash == token_hash("secreto-en-claro")
    assert "secreto-en-claro" not in flat
    assert str(row.tenant_id) == TA and str(row.user_id) == user
    assert row.revoked_at is None
    assert abs(row.expires_at - expires) < timedelta(seconds=1)
    assert types["expires_at"] == types["created_at"] == "timestamp with time zone"
    assert set(types) == {
        "id",
        "tenant_id",
        "user_id",
        "token_hash",
        "created_at",
        "updated_at",
        "expires_at",
        "revoked_at",
    }


def test_expires_at_must_be_after_created_at(app: Engine, admin: Engine) -> None:
    user, _ = make_user(admin)
    with pytest.raises((IntegrityError, DBAPIError)):
        new_session(app, user, "ya-caducada", expires=datetime.now(UTC) - timedelta(minutes=1))
    with pytest.raises(IntegrityError), admin.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO auth_session (tenant_id, user_id, token_hash, created_at, "
                "expires_at) VALUES (:t, :u, :h, now(), now() - interval '1 hour')"
            ),
            {"t": TA, "u": user, "h": "b" * 64},
        )


def test_token_hash_is_unique(app: Engine, admin: Engine) -> None:
    user, _ = make_user(admin)
    new_session(app, user, "repetido")
    with pytest.raises(IntegrityError):
        new_session(app, user, "repetido")


def test_resolve_session_reads_roles_and_profile_from_the_database(
    app: Engine, admin: Engine
) -> None:
    user, _ = make_user(admin, roles="{technician}")
    new_session(app, user, "tok-resolve")
    with app.begin() as conn:
        result = conn.execute(
            text("SELECT * FROM resolve_session(:h)"), {"h": token_hash("tok-resolve")}
        )
        assert list(result.keys()) == [
            "user_id",
            "tenant_id",
            "roles",
            "active",
            "name",
            "language",
        ]
        row = result.one()
    assert (str(row.user_id), str(row.tenant_id), row.roles, row.active) == (
        user,
        TA,
        ["technician"],
        True,
    )
    assert (row.name, row.language) == ("Nombre", "es")
    with admin.begin() as conn:  # el cambio de roles se ve en la siguiente petición
        conn.execute(
            text("UPDATE app_user SET roles = ARRAY['manager','technician'] WHERE id = :u"),
            {"u": user},
        )
    assert resolve(app, "tok-resolve")[0].roles == ["manager", "technician"]


def test_unknown_token_does_not_resolve(app: Engine) -> None:
    assert resolve(app, "no-existe") == []


def test_deactivated_user_session_does_not_resolve(app: Engine, admin: Engine) -> None:
    user, _ = make_user(admin)
    new_session(app, user, "tok-inactive")
    assert len(resolve(app, "tok-inactive")) == 1
    with admin.begin() as conn:
        conn.execute(text("UPDATE app_user SET active = false WHERE id = :u"), {"u": user})
    assert resolve(app, "tok-inactive") == []


def test_revoked_session_does_not_resolve(app: Engine, admin: Engine) -> None:
    user, _ = make_user(admin)
    new_session(app, user, "tok-revoke")
    with app.begin() as conn:
        assert (
            conn.execute(
                text("SELECT revoke_session(:h)"), {"h": token_hash("tok-revoke")}
            ).scalar_one()
            is True
        )
        again = conn.execute(
            text("SELECT revoke_session(:h)"), {"h": token_hash("tok-revoke")}
        ).scalar_one()
        unknown = conn.execute(text("SELECT revoke_session(:h)"), {"h": token_hash("nada")})
    assert again is False and unknown.scalar_one() is False
    assert resolve(app, "tok-revoke") == []


def test_expired_session_does_not_resolve(app: Engine, admin: Engine) -> None:
    user, _ = make_user(admin)
    new_session(app, user, "tok-expired")
    with admin.begin() as conn:
        conn.execute(
            text(
                "UPDATE auth_session SET created_at = now() - interval '2 hours', "
                "expires_at = now() - interval '1 hour' WHERE token_hash = :h"
            ),
            {"h": token_hash("tok-expired")},
        )
    assert resolve(app, "tok-expired") == []


def test_create_session_for_inactive_or_invited_user_returns_null(
    app: Engine, admin: Engine
) -> None:
    inactive, _ = make_user(admin, active=False)
    assert new_session(app, inactive, "tok-x1") is None
    with admin.connect() as conn:
        n = conn.execute(
            text("SELECT count(*) FROM auth_session WHERE token_hash = :h"),
            {"h": token_hash("tok-x1")},
        ).scalar_one()
    assert n == 0


# ---------------------------------------------------------------- aislamiento entre empresas


def test_session_of_a_never_resolves_in_context_of_b(app: Engine, admin: Engine) -> None:
    user, _ = make_user(admin, TA)
    new_session(app, user, "tok-iso")
    assert resolve(app, "tok-iso", as_tenant=TB) == []
    assert len(resolve(app, "tok-iso", as_tenant=TA)) == 1
    assert (
        len(resolve(app, "tok-iso")) == 1
    )  # sin contexto: es lo que ocurre antes de saber la empresa


def test_create_session_rejects_user_of_another_tenant(app: Engine, admin: Engine) -> None:
    user_a, _ = make_user(admin, TA)
    assert new_session(app, user_a, "tok-cross", tenant=TB) is None
    with app.begin() as conn:  # contexto de A pero se pide la empresa B
        conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TA})
        got = conn.execute(
            text(
                "SELECT create_session(CAST(:t AS uuid), CAST(:u AS uuid), :h, "
                "CAST(:e AS timestamptz))"
            ),
            {"t": TB, "u": user_a, "h": token_hash("tok-cross2"), "e": future()},
        ).scalar_one()
    assert got is None
    with admin.connect() as conn:
        n = conn.execute(
            text("SELECT count(*) FROM auth_session WHERE token_hash IN (:a, :b)"),
            {"a": token_hash("tok-cross"), "b": token_hash("tok-cross2")},
        ).scalar_one()
    assert n == 0


def test_definer_functions_in_context_a_do_not_touch_rows_of_b(app: Engine, admin: Engine) -> None:
    user_b, _ = make_user(admin, TB)
    for _ in range(2):
        fail(app, user_b, tenant=TB)
    new_session(app, user_b, "tok-b", tenant=TB)

    def in_context_a(sql: str, **params: object) -> Any:
        with app.begin() as conn:
            conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TA})
            return conn.execute(text(sql), params).all()

    assert (
        in_context_a(
            "SELECT * FROM record_login_failure(CAST(:u AS uuid), CAST(:t AS uuid))", u=user_b, t=TB
        )
        == []
    )
    in_context_a("SELECT reset_login_counter(CAST(:u AS uuid), CAST(:t AS uuid))", u=user_b, t=TB)
    assert in_context_a("SELECT revoke_session(:h)", h=token_hash("tok-b")) == [(False,)]
    assert user_state(admin, user_b).failed_login_count == 2
    assert len(resolve(app, "tok-b", as_tenant=TB)) == 1
    # Y con la empresa correcta sí actúan.
    with app.begin() as conn:
        conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TB})
        assert (
            conn.execute(text("SELECT revoke_session(:h)"), {"h": token_hash("tok-b")}).scalar_one()
            is True
        )


def test_app_sees_only_own_tenant_sessions_without_hash(app: Engine, admin: Engine) -> None:
    ua, _ = make_user(admin, TA)
    ub, _ = make_user(admin, TB)
    new_session(app, ua, "tok-vis-a", tenant=TA)
    new_session(app, ub, "tok-vis-b", tenant=TB)
    with app.connect() as conn:
        assert conn.execute(text("SELECT count(*) FROM auth_session")).scalar_one() == 0
        conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TA})
        tenants = {
            str(r[0]) for r in conn.execute(text("SELECT tenant_id FROM auth_session")).all()
        }
    assert tenants == {TA}


# ---------------------------------------------------------------- endurecimiento


def test_new_functions_hardening_and_exact_signatures(db: MigratedDb) -> None:
    admin = create_engine(db.admin_url)
    with admin.connect() as conn:
        rows = conn.execute(
            text(
                "SELECT p.oid::regprocedure::text, pg_get_function_result(p.oid), p.prosecdef, "
                "pg_get_userbyid(p.proowner), p.proconfig, "
                "has_function_privilege('public', p.oid, 'EXECUTE'), "
                "has_function_privilege('aeris_app', p.oid, 'EXECUTE') "
                "FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace "
                "WHERE n.nspname = 'public' AND p.proname IN ('record_login_failure', "
                "'reset_login_counter', 'create_session', 'resolve_session', 'revoke_session', "
                "'login_lookup')"
            )
        ).all()
        acl = conn.execute(
            text(
                "SELECT p.proname, p.proacl::text FROM pg_proc p "
                "JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' "
                "AND p.proname IN ('record_login_failure', 'reset_login_counter', "
                "'create_session', 'resolve_session', 'revoke_session', 'login_lookup')"
            )
        ).all()
    admin.dispose()
    found = {r[0].replace(", ", ","): r[1:] for r in rows}
    assert set(found) == set(NEW_FUNCTIONS)
    for signature, (result, secdef, owner, config, public_exec, app_exec) in found.items():
        assert result == NEW_FUNCTIONS[signature], signature
        assert secdef is True and owner == "aeris_auth", signature
        assert "search_path=pg_catalog, pg_temp" in config, signature
        assert public_exec is False and app_exec is True, signature
    for name, proacl in acl:  # ACL exacta: solo el propietario y aeris_app
        assert set(proacl.strip("{}").split(",")) == {
            "aeris_auth=X/aeris_auth",
            "aeris_app=X/aeris_auth",
        }, name


def test_public_cannot_execute_nor_touch_auth_session(db: MigratedDb) -> None:
    admin = create_engine(db.admin_url)
    with admin.connect() as conn:
        assert not conn.execute(
            text("SELECT has_table_privilege('public', 'auth_session', 'SELECT')")
        ).scalar_one()
        assert not conn.execute(
            text("SELECT has_column_privilege('aeris_app', 'auth_session', 'token_hash', 'SELECT')")
        ).scalar_one()
        owner, rls, force = conn.execute(
            text(
                "SELECT pg_get_userbyid(relowner), relrowsecurity, relforcerowsecurity "
                "FROM pg_class WHERE relname = 'auth_session'"
            )
        ).one()
        indexes = {
            r[0]
            for r in conn.execute(
                text("SELECT indexdef FROM pg_indexes WHERE tablename = 'auth_session'")
            )
        }
    admin.dispose()
    assert (owner, rls, force) == ("aeris_owner", True, True)
    joined = "\n".join(indexes)
    assert "UNIQUE INDEX" in joined and "(token_hash)" in joined
    assert "(tenant_id, user_id)" in joined and "(expires_at)" in joined


def test_composite_fk_blocks_cross_tenant_sessions(admin: Engine) -> None:
    user_a, _ = make_user(admin, TA)
    with pytest.raises(IntegrityError), admin.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO auth_session (tenant_id, user_id, token_hash, expires_at) "
                "VALUES (:t, :u, :h, now() + interval '1 hour')"
            ),
            {"t": TB, "u": user_a, "h": "c" * 64},
        )


def test_create_session_expiry_window(app: Engine, admin: Engine) -> None:
    """Tope defensivo: expires_at en (now, now + 24 h]; el límite superior es inclusivo."""
    user, _ = make_user(admin)
    for label, delta in (
        ("past", timedelta(minutes=-1)),
        ("now", timedelta(0)),
        ("over", timedelta(hours=24, minutes=1)),
    ):
        with pytest.raises(DBAPIError) as exc:
            new_session(app, user, f"tok-win-{label}", expires=datetime.now(UTC) + delta)
        assert getattr(exc.value.orig, "sqlstate", None) == "22023", label
        assert "invalid_session_expiry" in str(exc.value.orig), label
    assert new_session(app, user, "tok-win-ok", expires=future(0) + timedelta(minutes=1439))
    with admin.connect() as conn:
        n = conn.execute(
            text("SELECT count(*) FROM auth_session WHERE user_id = :u"), {"u": user}
        ).scalar_one()
    assert n == 1  # solo la válida


def test_app_cannot_set_credential_columns_on_app_user(app: Engine, admin: Engine) -> None:
    user, _ = make_user(admin)
    for column, value in (
        ("password_hash", "'x'"),
        ("failed_login_count", "0"),
        ("locked_until", "now()"),
    ):
        with app.connect() as conn:
            conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TA})
            with pytest.raises(ProgrammingError) as exc:
                conn.execute(
                    text(
                        "INSERT INTO app_user (tenant_id, name, email, roles, language, "
                        f"pressure_unit, {column}) VALUES (:t, 'N', 'z@x.test', "
                        f"ARRAY['admin'], 'es', 'bar', {value})"
                    ),
                    {"t": TA},
                )
            assert "InsufficientPrivilege" in type(exc.value.orig).__name__, column
        with app.connect() as conn:
            conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TA})
            with pytest.raises(ProgrammingError) as exc:
                conn.execute(
                    text(f"UPDATE app_user SET {column} = {value} WHERE id = :u"), {"u": user}
                )
            assert "InsufficientPrivilege" in type(exc.value.orig).__name__, column
