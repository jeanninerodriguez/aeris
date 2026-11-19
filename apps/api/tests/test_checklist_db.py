"""wo_checklist y wo_checklist_answer (migración 0008) en la base de datos.

SQL directo como aeris_app (la API) y aeris_owner (migraciones). Datos ficticios.
"""

from collections.abc import Iterator

import pytest
from sqlalchemy import Connection, Engine, create_engine, text
from sqlalchemy.exc import DataError, IntegrityError, ProgrammingError

from tests.conftest import MigratedDb

TA = "00000000-0000-0000-0000-00000000000a"
TB = "00000000-0000-0000-0000-00000000000b"
CA = "00000000-0000-0000-0000-0000000c00a1"
CB = "00000000-0000-0000-0000-0000000c00b1"
IA = "00000000-0000-0000-0000-0000000100a1"
IB = "00000000-0000-0000-0000-0000000100b1"
UA = "00000000-0000-0000-0000-0000000a00a1"
UB = "00000000-0000-0000-0000-0000000a00b1"
WA = "00000000-0000-0000-0000-000000a000a1"  # OT de A con checklist y una respuesta
WB = "00000000-0000-0000-0000-000000a000b1"  # OT de B con checklist y una respuesta
WA2 = "00000000-0000-0000-0000-000000a000a2"  # OT de A sin checklist

TABLES = ("wo_checklist", "wo_checklist_answer")
CHECKLIST_COLUMNS = {
    "id",
    "tenant_id",
    "work_order_id",
    "template_code",
    "template_version",
    "supply_air_temp_c",
    "return_air_temp_c",
    "air_speed_ms",
    "created_at",
    "updated_at",
}
ANSWER_COLUMNS = {
    "id",
    "tenant_id",
    "work_order_id",
    "item_code",
    "result",
    "observation",
    "created_at",
    "updated_at",
}
UPDATABLE = {
    "wo_checklist": {"supply_air_temp_c", "return_air_temp_c", "air_speed_ms"},
    "wo_checklist_answer": {"result", "observation"},
}

CHECKLIST = (
    "INSERT INTO wo_checklist (tenant_id, work_order_id, template_code, template_version, "
    "supply_air_temp_c, return_air_temp_c, air_speed_ms) "
    "VALUES (:t, :w, :code, :version, :supply, :ret, :speed)"
)
ANSWER = (
    "INSERT INTO wo_checklist_answer (tenant_id, work_order_id, item_code, result, observation) "
    "VALUES (:t, :w, :item, :result, :obs)"
)


def _cl(**kw: object) -> dict[str, object]:
    base: dict[str, object] = {
        "t": TA,
        "w": WA2,
        "code": "split_preventivo",
        "version": 1,
        "supply": None,
        "ret": None,
        "speed": None,
    }
    return base | kw


def _ans(**kw: object) -> dict[str, object]:
    base: dict[str, object] = {
        "t": TA,
        "w": WA,
        "item": "pipe_insulation",
        "result": "ok",
        "obs": None,
    }
    return base | kw


@pytest.fixture(scope="module")
def seeded(migrated_db: MigratedDb) -> MigratedDb:
    """Dos empresas con una OT con checklist y una respuesta; la empresa A tiene otra OT vacía."""
    engine = create_engine(migrated_db.owner_url)
    plan = ((TA, CA, IA, UA, WA, "A"), (TB, CB, IB, UB, WB, "B"))
    for t, c, inst, u, w, tag in plan:
        with engine.begin() as conn:
            conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": t})
            conn.execute(
                text("INSERT INTO tenant (id, name, tax_id) VALUES (:t, 'Empresa', :x)"),
                {"t": t, "x": f"TAX-{tag}"},
            )
            conn.execute(
                text(
                    "INSERT INTO app_user (id, tenant_id, name, email, roles, language, "
                    "pressure_unit) VALUES (:id, :t, 'U', :em, ARRAY['manager'], 'es', 'bar')"
                ),
                {"id": u, "t": t, "em": f"u@{tag.lower()}.test"},
            )
            conn.execute(
                text(
                    "INSERT INTO customer (id, tenant_id, type, name, tax_id, report_language) "
                    "VALUES (:id, :t, 'company', 'Cliente', :x, 'es')"
                ),
                {"id": c, "t": t, "x": f"NIF-{tag}"},
            )
            conn.execute(
                text(
                    "INSERT INTO installation (id, tenant_id, customer_id, name, address_line, "
                    "building_use) VALUES (:id, :t, :c, 'Sede', 'Calle Falsa 1', 'commercial')"
                ),
                {"id": inst, "t": t, "c": c},
            )
            for wo in (w, WA2) if t == TA else (w,):
                conn.execute(
                    text(
                        "INSERT INTO work_order (id, tenant_id, installation_id, type, status, "
                        "involves_refrigerant, has_checklist, created_by) VALUES (:id, :t, :i, "
                        "'preventive', 'in_progress', false, true, :u)"
                    ),
                    {"id": wo, "t": t, "i": inst, "u": u},
                )
            conn.execute(text(CHECKLIST), _cl(t=t, w=w))
            conn.execute(text(ANSWER), _ans(t=t, w=w))
    engine.dispose()
    return migrated_db


@pytest.fixture
def app(seeded: MigratedDb) -> Iterator[Engine]:
    engine = create_engine(seeded.app_url)
    yield engine
    engine.dispose()


@pytest.fixture
def conn(app: Engine) -> Iterator[Connection]:
    with app.connect() as connection:
        yield connection
        connection.rollback()


def as_tenant(conn: Connection, tenant: str) -> None:
    conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": tenant})


def count(conn: Connection, table: str) -> int:
    return int(conn.execute(text(f"SELECT count(*) FROM {table}")).scalar_one())


def expect_violation(conn: Connection, stmt: str, params: dict[str, object]) -> IntegrityError:
    with pytest.raises(IntegrityError) as exc, conn.begin_nested():
        conn.execute(text(stmt), params)
    return exc.value


def expect_rejected(
    conn: Connection, stmt: str, params: dict[str, object]
) -> IntegrityError | DataError:
    """Rechazo por CHECK (IntegrityError) o por desborde de numeric(6,2) (DataError)."""
    with pytest.raises((IntegrityError, DataError)) as exc, conn.begin_nested():
        conn.execute(text(stmt), params)
    return exc.value  # type: ignore[no-any-return]


def expect_no_privilege(conn: Connection, stmt: str) -> None:
    with pytest.raises(ProgrammingError) as exc, conn.begin_nested():
        conn.execute(text(stmt))
    assert "InsufficientPrivilege" in type(exc.value.orig).__name__, stmt


def constraint(err: IntegrityError) -> str | None:
    assert err.orig is not None
    return err.orig.diag.constraint_name  # type: ignore[attr-defined,no-any-return]


# --- Estructura -----------------------------------------------------------------------------


def test_tables_and_columns_exist(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    with engine.connect() as c:
        rows = c.execute(
            text(
                "SELECT table_name, column_name FROM information_schema.columns "
                "WHERE table_schema = 'public' "
                "AND table_name IN ('wo_checklist', 'wo_checklist_answer')"
            )
        ).all()
    engine.dispose()
    assert {c for t, c in rows if t == "wo_checklist"} == CHECKLIST_COLUMNS
    assert {c for t, c in rows if t == "wo_checklist_answer"} == ANSWER_COLUMNS


def test_measurement_types(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    with engine.connect() as c:
        rows = c.execute(
            text(
                "SELECT column_name, numeric_precision, numeric_scale FROM "
                "information_schema.columns WHERE table_name = 'wo_checklist' "
                "AND column_name IN ('supply_air_temp_c', 'return_air_temp_c', 'air_speed_ms')"
            )
        ).all()
    engine.dispose()
    assert len(rows) == 3
    assert all((p, s) == (6, 2) for _, p, s in rows)


def test_foreign_keys_are_composite_and_restrict(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    with engine.connect() as c:
        rows = c.execute(
            text(
                "SELECT conrelid::regclass::text, pg_get_constraintdef(oid) FROM pg_constraint "
                "WHERE contype = 'f' AND conrelid::regclass::text IN "
                "('wo_checklist', 'wo_checklist_answer')"
            )
        ).all()
    engine.dispose()
    for table in TABLES:
        defs = [d for t, d in rows if t == table]
        assert any("REFERENCES work_order(tenant_id, id)" in d for d in defs), table
        assert all("ON DELETE RESTRICT" in d for d in defs), table


def test_updated_at_trigger_exists(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    with engine.connect() as c:
        names = {
            r[0]
            for r in c.execute(
                text(
                    "SELECT tgname FROM pg_trigger WHERE NOT tgisinternal AND "
                    "tgrelid::regclass::text IN ('wo_checklist', 'wo_checklist_answer')"
                )
            )
        }
    engine.dispose()
    assert names == {f"{t}_set_updated_at" for t in TABLES}


def test_updated_at_changes_on_update(conn: Connection) -> None:
    as_tenant(conn, TA)
    sql = "SELECT updated_at FROM wo_checklist_answer WHERE work_order_id = :w"
    before = conn.execute(text(sql), {"w": WA}).scalar_one()
    conn.execute(text("SELECT pg_sleep(0.05)"))
    conn.execute(
        text("UPDATE wo_checklist_answer SET observation = 'x' WHERE work_order_id = :w"), {"w": WA}
    )
    assert conn.execute(text(sql), {"w": WA}).scalar_one() > before


# --- CHECKs y UNIQUE ------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("params", "name"),
    [
        (_ans(result="maybe"), "wo_checklist_answer_result_valid"),
        (_ans(result="OK"), "wo_checklist_answer_result_valid"),
        (_ans(result="incident", obs=None), "wo_checklist_answer_incident_needs_observation"),
        (_ans(result="incident", obs=""), "wo_checklist_answer_incident_needs_observation"),
        (_ans(result="incident", obs="   \n\t "), "wo_checklist_answer_incident_needs_observation"),
        (_ans(obs="x" * 2001), "wo_checklist_answer_observation_len"),
        (_ans(item="x" * 101), "wo_checklist_answer_item_code_len"),
        (_ans(item=""), "wo_checklist_answer_item_code_len"),
    ],
)
def test_invalid_answers_fail(conn: Connection, params: dict[str, object], name: str) -> None:
    as_tenant(conn, TA)
    assert constraint(expect_violation(conn, ANSWER, params)) == name


def test_valid_answers_are_accepted(conn: Connection) -> None:
    as_tenant(conn, TA)
    for n, (result, obs) in enumerate(
        (("ok", None), ("na", None), ("ok", "x" * 2000), ("incident", "Fuga de agua."), ("na", ""))
    ):
        conn.execute(text(ANSWER), _ans(item=f"item_{n}", result=result, obs=obs))


def test_incident_cannot_be_reached_by_update_without_observation(conn: Connection) -> None:
    as_tenant(conn, TA)
    stmt = "UPDATE wo_checklist_answer SET result = 'incident' WHERE work_order_id = :w"
    with pytest.raises(IntegrityError), conn.begin_nested():
        conn.execute(text(stmt), {"w": WA})


@pytest.mark.parametrize(
    ("params", "name"),
    [
        (_cl(speed=-0.01), "wo_checklist_air_speed_range"),
        (_cl(version=0), "wo_checklist_template_version_positive"),
        (_cl(code=""), "wo_checklist_template_code_len"),
        (_cl(code="x" * 101), "wo_checklist_template_code_len"),
    ],
)
def test_invalid_checklists_fail(conn: Connection, params: dict[str, object], name: str) -> None:
    as_tenant(conn, TA)
    assert constraint(expect_violation(conn, CHECKLIST, params)) == name


MEASUREMENTS = (
    ("supply", "supply_air_temp_c", "wo_checklist_supply_air_temp_range", -100, 100),
    ("ret", "return_air_temp_c", "wo_checklist_return_air_temp_range", -100, 100),
    ("speed", "air_speed_ms", "wo_checklist_air_speed_range", 0, 100),
)


@pytest.mark.parametrize(("key", "column", "name", "low", "high"), MEASUREMENTS)
def test_measurement_limits_are_accepted(
    conn: Connection, key: str, column: str, name: str, low: int, high: int
) -> None:
    as_tenant(conn, TA)
    for value in (low, high):
        savepoint = conn.begin_nested()
        conn.execute(text(CHECKLIST), _cl(**{key: value}))
        stored = conn.execute(
            text(f"SELECT {column} FROM wo_checklist WHERE work_order_id = :w"), {"w": WA2}
        ).scalar_one()
        assert stored == value
        savepoint.rollback()  # la OT WA2 queda sin checklist para el siguiente valor


@pytest.mark.parametrize(("key", "column", "name", "low", "high"), MEASUREMENTS)
@pytest.mark.parametrize("value", [100.01, -100.01, "NaN", 10000, 1e5])
def test_measurement_out_of_range_is_rejected(
    conn: Connection, key: str, column: str, name: str, low: int, high: int, value: object
) -> None:
    as_tenant(conn, TA)
    err = expect_rejected(conn, CHECKLIST, _cl(**{key: value}))
    if isinstance(err, IntegrityError):
        assert constraint(err) == name
    else:  # 10000 y 1e5 no caben en numeric(6,2): el desborde llega antes que el CHECK
        assert value in (10000, 1e5)


def test_valid_checklist_values_and_nullable_measurements(conn: Connection) -> None:
    as_tenant(conn, TA)
    conn.execute(text(CHECKLIST), _cl(supply=-5.5, ret=24.25, speed=0))  # inyección fría: <0 ok
    assert (
        conn.execute(
            text("SELECT supply_air_temp_c FROM wo_checklist WHERE work_order_id = :w"),
            {"w": WA2},
        ).scalar_one()
        == -5.5
    )


def test_one_checklist_per_work_order(conn: Connection) -> None:
    as_tenant(conn, TA)
    err = expect_violation(conn, CHECKLIST, _cl(w=WA))
    assert constraint(err) == "wo_checklist_tenant_work_order_key"


def test_one_answer_per_item_and_work_order(conn: Connection) -> None:
    as_tenant(conn, TA)
    err = expect_violation(conn, ANSWER, _ans())
    assert constraint(err) == "wo_checklist_answer_tenant_work_order_item_key"
    conn.execute(text(ANSWER), _ans(w=WA2))  # el mismo ítem en otra OT sí


def test_foreign_key_to_unknown_or_foreign_work_order_fails(conn: Connection) -> None:
    as_tenant(conn, TA)
    for stmt, params in ((CHECKLIST, _cl(w=WB)), (ANSWER, _ans(w=WB))):
        err = expect_violation(conn, stmt, params)
        assert "foreign key" in str(err.orig).lower()


# --- RLS ------------------------------------------------------------------------------------


def test_connected_as_aeris_app(conn: Connection) -> None:
    assert conn.execute(text("SELECT current_user")).scalar_one() == "aeris_app"


def test_without_tenant_context_nothing_is_visible(conn: Connection) -> None:
    for table in TABLES:
        assert count(conn, table) == 0, table


def test_each_tenant_sees_only_its_rows(conn: Connection) -> None:
    for tenant, wo in ((TA, WA), (TB, WB)):
        as_tenant(conn, tenant)
        for table in TABLES:
            rows = conn.execute(text(f"SELECT tenant_id::text, work_order_id::text FROM {table}"))
            assert set(rows.all()) == {(tenant, wo)}, table


def test_app_cannot_insert_for_another_tenant(conn: Connection) -> None:
    as_tenant(conn, TA)
    for stmt, params in (
        (CHECKLIST, _cl(t=TB, w=WB, code="otra")),
        (ANSWER, _ans(t=TB, w=WB, item="otro")),
    ):
        with pytest.raises(ProgrammingError) as exc, conn.begin_nested():
            conn.execute(text(stmt), params)
        assert "row-level security" in str(exc.value.orig)


def test_insert_without_tenant_context_fails(conn: Connection) -> None:
    for stmt, params in ((CHECKLIST, _cl()), (ANSWER, _ans(item="otro"))):
        with pytest.raises(ProgrammingError) as exc, conn.begin_nested():
            conn.execute(text(stmt), params)
        assert "row-level security" in str(exc.value.orig)


def test_update_does_not_reach_other_tenant_rows(conn: Connection) -> None:
    as_tenant(conn, TA)
    one = conn.execute(
        text("UPDATE wo_checklist SET air_speed_ms = 9 WHERE work_order_id = :w"), {"w": WB}
    )
    two = conn.execute(
        text("UPDATE wo_checklist_answer SET observation = 'x' WHERE work_order_id = :w"),
        {"w": WB},
    )
    assert (one.rowcount, two.rowcount) == (0, 0)
    as_tenant(conn, TB)
    assert conn.execute(text("SELECT air_speed_ms FROM wo_checklist")).scalar_one() is None
    assert conn.execute(text("SELECT observation FROM wo_checklist_answer")).scalar_one() is None


def test_app_cannot_move_a_row_to_another_tenant(conn: Connection) -> None:
    as_tenant(conn, TA)
    expect_no_privilege(conn, f"UPDATE wo_checklist SET tenant_id = '{TB}'")
    expect_no_privilege(conn, f"UPDATE wo_checklist_answer SET tenant_id = '{TB}'")


def test_rls_enabled_forced_and_policy_scoped(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    with engine.connect() as c:
        for table in TABLES:
            rls, force = c.execute(
                text(
                    "SELECT relrowsecurity, relforcerowsecurity FROM pg_class "
                    "WHERE oid = CAST(:t AS regclass)"
                ),
                {"t": f"public.{table}"},
            ).one()
            assert rls and force, table
            pol = c.execute(
                text("SELECT policyname, roles::text FROM pg_policies WHERE tablename = :t"),
                {"t": table},
            ).all()
            assert [p[0] for p in pol] == ["tenant_isolation"], table
            assert "aeris_app" in pol[0][1] and "aeris_owner" in pol[0][1]
    engine.dispose()


# --- Permisos -------------------------------------------------------------------------------


def test_app_can_update_only_saved_columns(conn: Connection) -> None:
    as_tenant(conn, TA)
    conn.execute(
        text(
            "UPDATE wo_checklist SET supply_air_temp_c = 12, return_air_temp_c = 26, "
            "air_speed_ms = 2.5 WHERE work_order_id = :w"
        ),
        {"w": WA},
    )
    conn.execute(
        text(
            "UPDATE wo_checklist_answer SET result = 'incident', observation = 'Sucio' "
            "WHERE work_order_id = :w"
        ),
        {"w": WA},
    )


@pytest.mark.parametrize(
    "assignment",
    [
        "template_code = 'otra'",
        "template_version = 2",
        "work_order_id = '00000000-0000-0000-0000-000000a000a2'",
        f"tenant_id = '{TB}'",
        "id = gen_random_uuid()",
        "created_at = now()",
        "updated_at = now()",
    ],
)
def test_app_cannot_update_immutable_checklist_columns(conn: Connection, assignment: str) -> None:
    as_tenant(conn, TA)
    expect_no_privilege(conn, f"UPDATE wo_checklist SET {assignment}")


@pytest.mark.parametrize(
    "assignment",
    [
        "item_code = 'otro'",
        "work_order_id = '00000000-0000-0000-0000-000000a000a2'",
        f"tenant_id = '{TB}'",
        "id = gen_random_uuid()",
        "created_at = now()",
        "updated_at = now()",
    ],
)
def test_app_cannot_update_immutable_answer_columns(conn: Connection, assignment: str) -> None:
    as_tenant(conn, TA)
    expect_no_privilege(conn, f"UPDATE wo_checklist_answer SET {assignment}")


def test_app_cannot_delete_or_truncate(conn: Connection) -> None:
    as_tenant(conn, TA)
    for table in TABLES:
        expect_no_privilege(conn, f"DELETE FROM {table}")
        expect_no_privilege(conn, f"TRUNCATE {table}")


def test_exact_privileges_per_role(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    privs = ("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER")
    with engine.connect() as c:
        for table in TABLES:
            granted = {
                p
                for p in privs
                if c.execute(
                    text("SELECT has_table_privilege('aeris_app', :t, :p)"),
                    {"t": f"public.{table}", "p": p},
                ).scalar_one()
            }
            assert granted == {"SELECT", "INSERT"}, table  # UPDATE solo por columnas
            for role in ("aeris_auth", "public"):
                for p in privs:
                    assert not c.execute(
                        text("SELECT has_table_privilege(:r, :t, :p)"),
                        {"r": role, "t": f"public.{table}", "p": p},
                    ).scalar_one(), (role, table, p)
            cols = c.execute(
                text(
                    "SELECT grantee, column_name, privilege_type "
                    "FROM information_schema.column_privileges "
                    "WHERE table_name = :t AND grantee NOT IN ('aeris_owner')"
                ),
                {"t": table},
            ).all()
            assert {g for g, _, _ in cols} == {"aeris_app"}, table
            assert {c_ for _, c_, p in cols if p == "UPDATE"} == UPDATABLE[table], table
    engine.dispose()
