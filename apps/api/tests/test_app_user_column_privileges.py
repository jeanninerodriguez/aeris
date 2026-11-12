"""aeris_app no puede leer app_user.password_hash ni el estado de bloqueo (migración 0006).

Mínimo privilegio: la contraseña solo se comprueba en funciones de aeris_auth (SECURITY DEFINER).
Se conecta como aeris_app, igual que la API. El alta de datos usa el superusuario del contenedor.
"""

from collections.abc import Iterator

import pytest
from sqlalchemy import Connection, Engine, create_engine, text
from sqlalchemy.exc import ProgrammingError

from tests.conftest import MigratedDb

TA = "00000000-0000-0000-0000-0000000000d1"
TB = "00000000-0000-0000-0000-0000000000d2"
UA = "00000000-0000-0000-0000-0000000000d3"
UB = "00000000-0000-0000-0000-0000000000d4"
EMAIL_A = "ana@d1.test"
HASH_A = "hash-secreto-a"

GRANTED = (
    "id",
    "tenant_id",
    "name",
    "email",
    "active",
    "roles",
    "language",
    "pressure_unit",
    "created_at",
    "updated_at",
)
EXCLUDED = ("password_hash", "failed_login_count", "locked_until")


@pytest.fixture(scope="module")
def db(migrated_db: MigratedDb) -> MigratedDb:
    admin = create_engine(migrated_db.admin_url)
    with admin.begin() as conn:
        for tenant, tax, user, mail, pwd in (
            (TA, "TAX-D1", UA, EMAIL_A, HASH_A),
            (TB, "TAX-D2", UB, "bea@d2.test", "hash-secreto-b"),
        ):
            conn.execute(
                text("INSERT INTO tenant (id, name, tax_id) VALUES (:t, 'E', :x)"),
                {"t": tenant, "x": tax},
            )
            conn.execute(
                text(
                    "INSERT INTO app_user (id, tenant_id, name, email, password_hash, roles, "
                    "language, pressure_unit) VALUES (:u, :t, 'U', :m, :p, "
                    "ARRAY['technician'], 'es', 'bar')"
                ),
                {"u": user, "t": tenant, "m": mail, "p": pwd},
            )
    admin.dispose()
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


# ---- 1 y 2: las columnas excluidas no se pueden leer, ni filtrando por ellas


@pytest.mark.parametrize(
    "stmt",
    [
        "SELECT password_hash FROM app_user",
        "SELECT * FROM app_user",
        "SELECT failed_login_count FROM app_user",
        "SELECT locked_until FROM app_user",
        "SELECT id FROM app_user WHERE password_hash IS NOT NULL",
        "SELECT id FROM app_user WHERE failed_login_count > 0",
        "SELECT id FROM app_user WHERE locked_until IS NULL",
        "SELECT id FROM app_user ORDER BY password_hash",
    ],
)
def test_app_cannot_read_excluded_columns(conn: Connection, stmt: str) -> None:
    assert_insufficient_privilege(conn, stmt)


# ---- 3: las columnas concedidas se leen con contexto de empresa


@pytest.mark.parametrize("column", GRANTED)
def test_app_reads_each_granted_column_for_its_tenant(conn: Connection, column: str) -> None:
    rows = conn.execute(text(f"SELECT {column} FROM app_user")).all()
    assert len(rows) == 1, column
    assert rows[0][0] is not None, column


def test_app_reads_all_granted_columns_together(conn: Connection) -> None:
    row = conn.execute(text(f"SELECT {', '.join(GRANTED)} FROM app_user")).one()
    values = dict(zip(GRANTED, row, strict=True))
    assert str(values["id"]) == UA
    assert str(values["tenant_id"]) == TA
    assert values["email"] == EMAIL_A


def test_app_does_not_see_other_tenant_users(conn: Connection) -> None:
    assert (
        conn.execute(text("SELECT count(*) FROM app_user WHERE id = :u"), {"u": UB}).scalar_one()
        == 0
    )


# ---- 4: privilegios por columna


def test_column_privileges_for_app_and_auth(db: MigratedDb) -> None:
    engine: Engine = create_engine(db.admin_url)

    def has_col(role: str, column: str) -> bool:
        with engine.connect() as c:
            return bool(
                c.execute(
                    text("SELECT has_column_privilege(:r, 'public.app_user', :c, 'SELECT')"),
                    {"r": role, "c": column},
                ).scalar_one()
            )

    for column in GRANTED:
        assert has_col("aeris_app", column), column
    for column in EXCLUDED:
        assert not has_col("aeris_app", column), column
    # aeris_auth mantiene lo que necesitan sus funciones SECURITY DEFINER.
    for column in ("password_hash", "failed_login_count", "locked_until"):
        assert has_col("aeris_auth", column), column
    engine.dispose()


def test_every_app_user_column_is_classified(db: MigratedDb) -> None:
    """Una columna nueva en app_user obliga a decidir si aeris_app la lee."""
    engine = create_engine(db.admin_url)
    with engine.connect() as c:
        columns = {
            r[0]
            for r in c.execute(
                text(
                    "SELECT column_name FROM information_schema.columns "
                    "WHERE table_schema = 'public' AND table_name = 'app_user'"
                )
            )
        }
    engine.dispose()
    assert columns == set(GRANTED) | set(EXCLUDED)


# ---- 6: las funciones de aeris_auth siguen funcionando para aeris_app


def test_login_lookup_as_app_still_returns_hash(conn: Connection) -> None:
    row = conn.execute(text("SELECT * FROM login_lookup(:m)"), {"m": EMAIL_A}).one()
    assert (str(row.id), str(row.tenant_id), row.password_hash, row.active) == (
        UA,
        TA,
        HASH_A,
        True,
    )


def test_auth_functions_still_work_as_app(db: MigratedDb) -> None:
    engine = create_engine(db.app_url)
    with engine.begin() as c:
        failed = c.execute(
            text("SELECT * FROM record_login_failure(CAST(:u AS uuid), CAST(:t AS uuid))"),
            {"u": UA, "t": TA},
        ).one()
        assert failed.new_failed_count == 1
        c.execute(
            text("SELECT reset_login_counter(CAST(:u AS uuid), CAST(:t AS uuid))"),
            {"u": UA, "t": TA},
        )
    engine.dispose()
