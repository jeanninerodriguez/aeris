"""Aislamiento entre empresas a nivel de base de datos, conectado como aeris_app."""

from collections.abc import Iterator

import pytest
from sqlalchemy import Connection, Engine, create_engine, text
from sqlalchemy.exc import DBAPIError, ProgrammingError

from aeris.config import Settings
from tests.conftest import MigratedDb

TA = "00000000-0000-0000-0000-00000000000a"
TB = "00000000-0000-0000-0000-00000000000b"
UA = "00000000-0000-0000-0000-0000000000a1"
UB = "00000000-0000-0000-0000-0000000000b1"


@pytest.fixture(scope="module")
def seeded(migrated_db: MigratedDb) -> MigratedDb:
    """Dos empresas con un usuario, una fila de prueba y un asiento de auditoría cada una."""
    engine = create_engine(migrated_db.owner_url)
    for tenant, user, mail in ((TA, UA, "Ana@A.test"), (TB, UB, "bea@b.test")):
        with engine.begin() as conn:
            conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": tenant})
            conn.execute(
                text("INSERT INTO tenant (id, name, tax_id) VALUES (:t, :n, :tax)"),
                {"t": tenant, "n": f"Empresa {mail}", "tax": f"TAX-{tenant[-1]}"},
            )
            conn.execute(
                text(
                    "INSERT INTO app_user (id, tenant_id, name, email, password_hash, roles, "
                    "language, pressure_unit) VALUES (:u, :t, 'U', :m, 'hash', "
                    "ARRAY['technician'], 'es', 'bar')"
                ),
                {"u": user, "t": tenant, "m": mail},
            )
            conn.execute(
                text("INSERT INTO rls_probe (tenant_id, note) VALUES (:t, :n)"),
                {"t": tenant, "n": f"nota {tenant[-1]}"},
            )
            conn.execute(
                text(
                    "INSERT INTO audit_log (tenant_id, user_id, entity, entity_id, action_type, "
                    "delta_payload) VALUES (:t, :u, 'rls_probe', :u, 'create', '{}')"
                ),
                {"t": tenant, "u": user},
            )
    engine.dispose()
    return migrated_db


@pytest.fixture
def conn(seeded: MigratedDb) -> Iterator[Connection]:
    engine = create_engine(seeded.app_url)
    with engine.connect() as connection:
        yield connection
        connection.rollback()
    engine.dispose()


def as_tenant(conn: Connection, tenant: str) -> None:
    conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": tenant})


def count(conn: Connection, table: str) -> int:
    return int(conn.execute(text(f"SELECT count(*) FROM {table}")).scalar_one())


# credential queda fuera del recuento: desde la 0007 aeris_app no puede leerla (ver abajo).
TABLES = ("tenant", "app_user", "audit_log", "sync_operation", "rls_probe")


def test_connected_as_aeris_app(conn: Connection) -> None:
    assert conn.execute(text("SELECT current_user")).scalar_one() == "aeris_app"


@pytest.mark.parametrize("context", [None, "", TA])
def test_credential_is_unreachable_for_app_with_or_without_context(
    conn: Connection, context: str | None
) -> None:
    # Antes de la 0007 este caso comprobaba 0 filas visibles; ahora la tabla no se puede ni leer
    # ni escribir, con cualquier contexto de empresa.
    if context is not None:
        as_tenant(conn, context)
    for stmt in (
        "SELECT count(*) FROM credential",
        "INSERT INTO credential (tenant_id, user_id, type, number, category) "
        f"VALUES ('{TA}', '{UA}', 'gas', '1', 'any_load')",
        "UPDATE credential SET number = 'x'",
    ):
        with pytest.raises(ProgrammingError) as exc:
            conn.execute(text(stmt))
        assert "InsufficientPrivilege" in type(exc.value.orig).__name__, stmt
        conn.rollback()
        if context is not None:
            as_tenant(conn, context)


def test_without_tenant_context_no_rows_are_visible(conn: Connection) -> None:
    for table in TABLES:
        assert count(conn, table) == 0, table


def test_empty_tenant_context_sees_nothing_and_cannot_insert(conn: Connection) -> None:
    as_tenant(conn, "")
    for table in TABLES:
        assert count(conn, table) == 0, table
    with pytest.raises(ProgrammingError):
        conn.execute(text("INSERT INTO rls_probe (tenant_id) VALUES (:t)"), {"t": TA})


def test_insert_without_context_fails(conn: Connection) -> None:
    with pytest.raises(ProgrammingError):
        conn.execute(text("INSERT INTO rls_probe (tenant_id) VALUES (:t)"), {"t": TA})


def test_invalid_tenant_value_fails_closed(conn: Connection) -> None:
    as_tenant(conn, "no-es-un-uuid")
    with pytest.raises(DBAPIError):
        count(conn, "rls_probe")


def test_tenant_sees_only_its_own_rows(conn: Connection) -> None:
    as_tenant(conn, TA)
    for table in ("tenant", "app_user", "rls_probe", "audit_log"):
        assert count(conn, table) == 1, table
    assert str(conn.execute(text("SELECT id FROM tenant")).scalar_one()) == TA
    assert conn.execute(text("SELECT note FROM rls_probe")).scalar_one() == "nota a"


def test_tenant_cannot_read_or_modify_other_tenant_rows(conn: Connection) -> None:
    as_tenant(conn, TA)
    assert (
        conn.execute(
            text("SELECT count(*) FROM rls_probe WHERE tenant_id = :t"), {"t": TB}
        ).scalar_one()
        == 0
    )
    updated = conn.execute(
        text("UPDATE rls_probe SET note = 'hack' WHERE tenant_id = :t"), {"t": TB}
    )
    assert updated.rowcount == 0
    updated = conn.execute(text("UPDATE app_user SET name = 'hack' WHERE id = :u"), {"u": UB})
    assert updated.rowcount == 0
    updated = conn.execute(text("UPDATE tenant SET name = 'hack' WHERE id = :t"), {"t": TB})
    assert updated.rowcount == 0
    as_tenant(conn, TB)
    assert conn.execute(text("SELECT note FROM rls_probe")).scalar_one() == "nota b"


def test_cannot_insert_for_another_tenant(conn: Connection) -> None:
    as_tenant(conn, TA)
    with pytest.raises(ProgrammingError):
        conn.execute(text("INSERT INTO rls_probe (tenant_id, note) VALUES (:t, 'x')"), {"t": TB})


def test_cannot_move_a_row_to_another_tenant(conn: Connection) -> None:
    as_tenant(conn, TA)
    with pytest.raises(ProgrammingError):
        conn.execute(text("UPDATE rls_probe SET tenant_id = :t"), {"t": TB})


def test_set_local_does_not_leak_to_next_transaction(seeded: MigratedDb) -> None:
    engine: Engine = create_engine(seeded.app_url, pool_size=1, max_overflow=0)
    with engine.connect() as c1:
        as_tenant(c1, TA)
        assert count(c1, "rls_probe") == 1
        c1.commit()
    with engine.connect() as c2:  # misma conexión del pool
        assert count(c2, "rls_probe") == 0
    engine.dispose()


def test_app_cannot_insert_tenants_or_change_tax_id(conn: Connection) -> None:
    as_tenant(conn, TA)
    with pytest.raises(ProgrammingError):
        conn.execute(
            text("INSERT INTO tenant (id, name, tax_id) VALUES (:t, 'N', 'N-1')"), {"t": TA}
        )
    conn.rollback()
    as_tenant(conn, TA)
    with pytest.raises(ProgrammingError):
        conn.execute(text("UPDATE tenant SET tax_id = 'otro'"))
    conn.rollback()
    as_tenant(conn, TA)
    assert conn.execute(text("UPDATE tenant SET name = 'Nuevo'")).rowcount == 1


def test_append_only_tables_deny_update_and_delete(conn: Connection) -> None:
    as_tenant(conn, TA)
    for stmt in ("UPDATE audit_log SET action_type = 'x'", "DELETE FROM audit_log"):
        with pytest.raises(ProgrammingError):
            conn.execute(text(stmt))
        conn.rollback()
        as_tenant(conn, TA)


def test_audit_insert_only_for_own_tenant(conn: Connection) -> None:
    as_tenant(conn, TA)
    insert = (
        "INSERT INTO audit_log (tenant_id, entity, entity_id, action_type, delta_payload) "
        "VALUES (:t, 'x', :e, 'create', '{}')"
    )
    conn.execute(text(insert), {"t": TA, "e": UA})
    with pytest.raises(ProgrammingError):
        conn.execute(text(insert), {"t": TB, "e": UA})


def test_login_lookup_returns_four_columns_case_insensitive(conn: Connection) -> None:
    result = conn.execute(text("SELECT * FROM login_lookup('ANA@a.TEST')"))
    assert list(result.keys()) == ["id", "tenant_id", "password_hash", "active"]
    row = result.one()
    assert (str(row.id), str(row.tenant_id), row.password_hash, row.active) == (
        UA,
        TA,
        "hash",
        True,
    )
    assert conn.execute(text("SELECT * FROM login_lookup('nadie@x.test')")).all() == []


def test_login_lookup_not_executable_by_public(migrated_db: MigratedDb) -> None:
    engine = create_engine(migrated_db.admin_url)
    with engine.connect() as c:
        assert not c.execute(
            text("SELECT has_function_privilege('public', 'login_lookup(text)', 'EXECUTE')")
        ).scalar_one()
        assert c.execute(
            text("SELECT has_function_privilege('aeris_app', 'login_lookup(text)', 'EXECUTE')")
        ).scalar_one()
    engine.dispose()


def test_direct_select_on_app_user_without_context_returns_nothing(conn: Connection) -> None:
    # Columnas concedidas a aeris_app (sin password_hash, failed_login_count ni locked_until).
    cols = (
        "id, tenant_id, name, email, active, roles, language, pressure_unit, created_at, updated_at"
    )
    assert conn.execute(text(f"SELECT {cols} FROM app_user")).all() == []
    assert conn.execute(text(f"SELECT {cols} FROM app_user WHERE email = 'ana@a.test'")).all() == []


def test_api_role_is_not_superuser_nor_bypassrls(conn: Connection) -> None:
    sup, bypass = conn.execute(
        text("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user")
    ).one()
    assert (sup, bypass) == (False, False)


def test_default_api_role_is_aeris_app() -> None:
    # Guarda de configuración: la API no puede conectar con el superusuario del contenedor.
    settings = Settings(_env_file=None)
    assert settings.database_url.username == "aeris_app"
    assert settings.migrations_database_url.username == "aeris_owner"
    assert settings.database_url.username != settings.postgres_user


def test_superuser_sees_everything_so_api_must_not_use_it(
    seeded: MigratedDb,
) -> None:
    # Documenta por qué la API no puede usar aeris_dev: un superusuario se salta RLS incluso
    # con FORCE ROW LEVEL SECURITY.
    engine = create_engine(seeded.admin_url)
    with engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM rls_probe")).scalar_one() == 2
    engine.dispose()
