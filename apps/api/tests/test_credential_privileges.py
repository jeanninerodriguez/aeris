"""aeris_app no tiene ningún acceso a `credential` (migración 0007).

Los certificados están fuera de V0 y la API no los lee ni escribe. Mínimo privilegio: ni tabla
completa ni columnas con SELECT. El módulo de usuarios concederá lo que necesite en su migración.
"""

from collections.abc import Iterator

import pytest
from alembic import command
from sqlalchemy import Connection, create_engine, text
from sqlalchemy.exc import ProgrammingError

from tests.conftest import MigratedDb, alembic_config

TA = "00000000-0000-0000-0000-0000000000e1"
UA = "00000000-0000-0000-0000-0000000000e3"

# Columnas que aeris_app puede leer. Vacío: ninguna. Si el módulo de usuarios concede alguna,
# se mueve aquí desde EXCLUDED_SELECT en la misma migración.
ALLOWED_SELECT: set[str] = set()
EXCLUDED_SELECT = {
    "id",
    "tenant_id",
    "user_id",
    "type",
    "number",
    "category",
    "expires_on",
    "created_at",
    "updated_at",
}


def _columns(db: MigratedDb) -> set[str]:
    engine = create_engine(db.admin_url)
    with engine.connect() as c:
        rows = c.execute(
            text(
                "SELECT column_name FROM information_schema.columns "
                "WHERE table_schema = 'public' AND table_name = 'credential'"
            )
        )
        columns = {r[0] for r in rows}
    engine.dispose()
    return columns


@pytest.fixture(scope="module")
def db(migrated_db: MigratedDb) -> MigratedDb:
    """Una fila en credential, creada con el propietario (aeris_app ya no puede insertar)."""
    owner = create_engine(migrated_db.owner_url)
    with owner.begin() as conn:
        conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TA})
        conn.execute(
            text("INSERT INTO tenant (id, name, tax_id) VALUES (:t, 'E', 'TAX-E1')"), {"t": TA}
        )
        conn.execute(
            text(
                "INSERT INTO app_user (id, tenant_id, name, email, password_hash, roles, "
                "language, pressure_unit) VALUES (:u, :t, 'U', 'ana@e1.test', 'h', "
                "ARRAY['technician'], 'es', 'bar')"
            ),
            {"u": UA, "t": TA},
        )
        conn.execute(
            text(
                "INSERT INTO credential (tenant_id, user_id, type, number, category) "
                "VALUES (:t, :u, 'gas', '123', 'any_load')"
            ),
            {"t": TA, "u": UA},
        )
    owner.dispose()
    return migrated_db


@pytest.fixture
def conn(db: MigratedDb) -> Iterator[Connection]:
    engine = create_engine(db.app_url)
    with engine.connect() as connection:
        assert connection.execute(text("SELECT current_user")).scalar_one() == "aeris_app"
        connection.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TA})
        yield connection
        connection.rollback()
    engine.dispose()


def assert_insufficient_privilege(conn: Connection, stmt: str) -> None:
    with pytest.raises(ProgrammingError) as exc:
        conn.execute(text(stmt))
    assert "InsufficientPrivilege" in type(exc.value.orig).__name__, stmt


def _has_table(db: MigratedDb, priv: str) -> bool:
    engine = create_engine(db.admin_url)
    with engine.connect() as c:
        value = c.execute(
            text("SELECT has_table_privilege('aeris_app', 'public.credential', :p)"), {"p": priv}
        ).scalar_one()
    engine.dispose()
    return bool(value)


def _has_col(db: MigratedDb, column: str, priv: str = "SELECT") -> bool:
    engine = create_engine(db.admin_url)
    with engine.connect() as c:
        value = c.execute(
            text("SELECT has_column_privilege('aeris_app', 'public.credential', :c, :p)"),
            {"c": column, "p": priv},
        ).scalar_one()
    engine.dispose()
    return bool(value)


# ---- 1: INSERT y UPDATE denegados


def test_app_has_no_insert_or_update_privilege(db: MigratedDb) -> None:
    for priv in ("INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER"):
        assert not _has_table(db, priv), priv


def test_app_cannot_insert_into_credential(conn: Connection) -> None:
    assert_insufficient_privilege(
        conn,
        f"INSERT INTO credential (tenant_id, user_id, type, number, category) "
        f"VALUES ('{TA}', '{UA}', 'rite', '9', NULL)",
    )


def test_app_cannot_update_credential(conn: Connection) -> None:
    assert_insufficient_privilege(conn, "UPDATE credential SET number = 'x'")


# ---- 2: ninguna columna con SELECT (ni tabla completa)


def test_app_has_no_table_select(db: MigratedDb) -> None:
    assert not _has_table(db, "SELECT")


@pytest.mark.parametrize("column", sorted(EXCLUDED_SELECT))
def test_app_has_no_column_privileges(db: MigratedDb, column: str) -> None:
    for priv in ("SELECT", "INSERT", "UPDATE", "REFERENCES"):
        assert not _has_col(db, column, priv), (column, priv)


@pytest.mark.parametrize("column", sorted(EXCLUDED_SELECT))
def test_app_cannot_select_any_column(conn: Connection, column: str) -> None:
    assert_insufficient_privilege(conn, f"SELECT {column} FROM credential")


@pytest.mark.parametrize(
    "stmt",
    [
        "SELECT * FROM credential",
        "SELECT count(*) FROM credential",
        "SELECT 1 FROM credential",
        "SELECT id FROM credential WHERE number = '123'",
    ],
)
def test_app_cannot_read_credential_in_any_form(conn: Connection, stmt: str) -> None:
    assert_insufficient_privilege(conn, stmt)


# ---- 3: columnas permitidas (vacío hoy, mecanismo listo)


def test_allowed_columns_have_select(db: MigratedDb) -> None:
    for column in ALLOWED_SELECT:
        assert _has_col(db, column), column


def test_allowed_select_is_empty_by_decision() -> None:
    assert not ALLOWED_SELECT


# ---- 4: clasificación


def test_every_credential_column_is_classified(db: MigratedDb) -> None:
    both = ALLOWED_SELECT & EXCLUDED_SELECT
    assert not both, f"Columnas en ALLOWED_SELECT y EXCLUDED_SELECT a la vez: {sorted(both)}"
    classified = ALLOWED_SELECT | EXCLUDED_SELECT
    columns = _columns(db)
    unclassified = columns - classified
    stale = classified - columns
    assert not unclassified, (
        f"Columnas nuevas de credential sin clasificar: {sorted(unclassified)}. "
        "Añádelas a ALLOWED_SELECT (si aeris_app debe leerlas, con su GRANT en una migración) "
        "o a EXCLUDED_SELECT en tests/test_credential_privileges.py."
    )
    assert not stale, (
        f"Columnas clasificadas que ya no existen en credential: {sorted(stale)}. "
        "Quítalas de tests/test_credential_privileges.py."
    )


# ---- 5: el downgrade restaura la 0001


def test_downgrade_restores_0001_privileges(empty_db: MigratedDb) -> None:
    config = alembic_config(empty_db.owner_url)
    command.upgrade(config, "head")
    for priv in ("SELECT", "INSERT", "UPDATE"):
        assert not _has_table(empty_db, priv), priv
    command.downgrade(config, "0006")
    for priv in ("SELECT", "INSERT", "UPDATE"):
        assert _has_table(empty_db, priv), priv
    for priv in ("DELETE", "TRUNCATE", "REFERENCES", "TRIGGER"):
        assert not _has_table(empty_db, priv), priv
    command.upgrade(config, "head")
    for priv in ("SELECT", "INSERT", "UPDATE"):
        assert not _has_table(empty_db, priv), priv
