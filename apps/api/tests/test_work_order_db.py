"""work_order y wo_equipment (migración 0005) en la base de datos.

SQL directo como aeris_app (la API) y aeris_owner (migraciones). Datos ficticios.
"""

from collections.abc import Iterator

import pytest
from sqlalchemy import Connection, Engine, create_engine, text
from sqlalchemy.exc import IntegrityError, ProgrammingError

from tests.conftest import MigratedDb

TA = "00000000-0000-0000-0000-00000000000a"
TB = "00000000-0000-0000-0000-00000000000b"
CA = "00000000-0000-0000-0000-0000000c00a1"
CB = "00000000-0000-0000-0000-0000000c00b1"
IA = "00000000-0000-0000-0000-0000000100a1"  # instalación de A
IA2 = "00000000-0000-0000-0000-0000000100a2"  # segunda instalación de A
IB = "00000000-0000-0000-0000-0000000100b1"
EA = "00000000-0000-0000-0000-0000000e00a1"  # equipo de A en IA
EA2 = "00000000-0000-0000-0000-0000000e00a2"  # equipo de A en IA2
EB = "00000000-0000-0000-0000-0000000e00b1"
UA = "00000000-0000-0000-0000-0000000a00a1"  # usuario de A
UB = "00000000-0000-0000-0000-0000000a00b1"  # usuario de B
WA = "00000000-0000-0000-0000-000000a000a1"  # OT de A en IA
WB = "00000000-0000-0000-0000-000000a000b1"  # OT de B en IB

TABLES = ("work_order", "wo_equipment")
UPDATABLE = {
    "status",
    "assigned_technician_id",
    "scheduled_date",
    "assigned_at",
    "started_at",
    "submitted_at",
    "closed_at",
    "unlocked_blocks",
    "approved_by",  # 0011
}
WORK_ORDER_COLUMNS = {
    "id",
    "tenant_id",
    "installation_id",
    "type",
    "status",
    "assigned_technician_id",
    "scheduled_date",
    "involves_refrigerant",
    "has_checklist",
    "criticality",
    "reason",
    "description",
    "created_by",
    "assigned_at",
    "started_at",
    "submitted_at",
    "closed_at",
    "approved_by",  # 0011
    "unlocked_blocks",
    "created_at",
    "updated_at",
}
WO_EQUIPMENT_COLUMNS = {
    "id",
    "tenant_id",
    "work_order_id",
    "equipment_id",
    "installation_id",
    "position",
    "created_at",
    "updated_at",
}

WORK_ORDER = (
    "INSERT INTO work_order (id, tenant_id, installation_id, type, status, "
    "involves_refrigerant, has_checklist, criticality, reason, description, created_by, "
    "unlocked_blocks) VALUES (:id, :t, :i, :type, :status, false, true, :crit, :reason, "
    ":desc, :by, CAST(:blocks AS text[]))"
)
WO_EQUIPMENT = (
    "INSERT INTO wo_equipment (id, tenant_id, work_order_id, equipment_id, installation_id, "
    "position) VALUES (:id, :t, :w, :e, :i, :pos)"
)


def _wo(**kw: object) -> dict[str, object]:
    base: dict[str, object] = {
        "id": "00000000-0000-0000-0000-000000a00f01",
        "t": TA,
        "i": IA,
        "type": "preventive",
        "status": "pending",
        "crit": None,
        "reason": None,
        "desc": None,
        "by": UA,
        "blocks": "{}",
    }
    return base | kw


def _woe(**kw: object) -> dict[str, object]:
    base: dict[str, object] = {
        "id": "00000000-0000-0000-0000-00000e0a0f01",
        "t": TA,
        "w": WA,
        "e": EA,
        "i": IA,
        "pos": 1,
    }
    return base | kw


@pytest.fixture(scope="module")
def seeded(migrated_db: MigratedDb) -> MigratedDb:
    """Dos empresas con cliente, instalación(es), equipo(s), usuario, una OT y su equipo."""
    engine = create_engine(migrated_db.owner_url)
    plan = (
        (TA, CA, (IA, IA2), (EA, EA2), UA, WA, "A"),
        (TB, CB, (IB,), (EB,), UB, WB, "B"),
    )
    for t, c, insts, equips, u, w, tag in plan:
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
            for inst, eq in zip(insts, equips, strict=True):
                conn.execute(
                    text(
                        "INSERT INTO installation (id, tenant_id, customer_id, name, "
                        "address_line, building_use) "
                        "VALUES (:id, :t, :c, 'Sede', 'Calle Falsa 1', 'commercial')"
                    ),
                    {"id": inst, "t": t, "c": c},
                )
                conn.execute(
                    text(
                        "INSERT INTO equipment (id, tenant_id, installation_id, typology) "
                        "VALUES (:id, :t, :i, 'wall_split')"
                    ),
                    {"id": eq, "t": t, "i": inst},
                )
            conn.execute(text(WORK_ORDER), _wo(id=w, t=t, i=insts[0], by=u, status="pending"))
            conn.execute(
                text(WO_EQUIPMENT),
                _woe(id=w.replace("a000", "e0a0"), t=t, w=w, e=equips[0], i=insts[0], pos=1),
            )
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


def expect_no_privilege(
    conn: Connection, stmt: str, params: dict[str, object] | None = None
) -> None:
    with pytest.raises(ProgrammingError) as exc, conn.begin_nested():
        conn.execute(text(stmt), params or {})
    assert "InsufficientPrivilege" in type(exc.value.orig).__name__, stmt


# --- Estructura -----------------------------------------------------------------------------


def test_tables_and_columns_exist(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    with engine.connect() as conn:
        rows = conn.execute(
            text(
                "SELECT table_name, column_name FROM information_schema.columns "
                "WHERE table_schema = 'public' AND table_name IN ('work_order', 'wo_equipment')"
            )
        ).all()
    engine.dispose()
    assert {c for t, c in rows if t == "work_order"} == WORK_ORDER_COLUMNS
    assert {c for t, c in rows if t == "wo_equipment"} == WO_EQUIPMENT_COLUMNS


def test_equipment_has_unique_tenant_id_installation(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    with engine.connect() as conn:
        defs = [
            r[0]
            for r in conn.execute(
                text(
                    "SELECT pg_get_constraintdef(oid) FROM pg_constraint "
                    "WHERE conrelid = 'equipment'::regclass AND contype = 'u'"
                )
            )
        ]
    engine.dispose()
    assert "UNIQUE (tenant_id, id, installation_id)" in defs


def test_foreign_keys_are_composite_and_restrict(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    with engine.connect() as conn:
        rows = conn.execute(
            text(
                "SELECT conrelid::regclass::text, pg_get_constraintdef(oid) FROM pg_constraint "
                "WHERE contype = 'f' AND conrelid::regclass::text IN "
                "('work_order', 'wo_equipment')"
            )
        ).all()
    engine.dispose()
    defs = [(t, d) for t, d in rows]
    assert all("ON DELETE RESTRICT" in d for _, d in defs)
    wo = [d for t, d in defs if t == "work_order"]
    assert any("REFERENCES installation(tenant_id, id)" in d for d in wo)
    # created_by, assigned_technician_id y (0011) approved_by
    assert sum("REFERENCES app_user(tenant_id, id)" in d for d in wo) == 3
    woe = [d for t, d in defs if t == "wo_equipment"]
    assert any("REFERENCES work_order(tenant_id, id, installation_id)" in d for d in woe)
    assert any("REFERENCES equipment(tenant_id, id, installation_id)" in d for d in woe)


def test_defaults_and_updated_at_trigger(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.owner_url)
    with engine.begin() as conn:
        as_tenant(conn, TA)
        row = conn.execute(
            text(
                "SELECT unlocked_blocks, created_at IS NOT NULL, assigned_technician_id "
                "FROM work_order WHERE id = :id"
            ),
            {"id": WA},
        ).one()
        before = conn.execute(
            text("SELECT updated_at FROM work_order WHERE id = :id"), {"id": WA}
        ).scalar_one()
    assert row == ([], True, None)
    with engine.begin() as conn:
        as_tenant(conn, TA)
        conn.execute(text("SELECT pg_sleep(0.05)"))
        conn.execute(text("UPDATE work_order SET reason = 'x' WHERE id = :id"), {"id": WA})
        after = conn.execute(
            text("SELECT updated_at FROM work_order WHERE id = :id"), {"id": WA}
        ).scalar_one()
        names = {
            r[0]
            for r in conn.execute(
                text(
                    "SELECT tgname FROM pg_trigger WHERE NOT tgisinternal "
                    "AND tgrelid::regclass::text IN ('work_order', 'wo_equipment')"
                )
            )
        }
        conn.execute(text("UPDATE work_order SET reason = NULL WHERE id = :id"), {"id": WA})
    engine.dispose()
    assert after > before
    assert names == {f"{t}_set_updated_at" for t in TABLES}


# --- CHECKs ---------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "params",
    [
        _wo(type="maintenance"),
        _wo(status="en_camino"),
        _wo(status="paused"),
        _wo(crit="urgent"),
        _wo(blocks="{signature}"),
        _wo(blocks="{photos,other}"),
        _wo(reason="x" * 2001),
        _wo(desc="x" * 5001),
    ],
)
def test_invalid_work_order_values_fail(conn: Connection, params: dict[str, object]) -> None:
    as_tenant(conn, TA)
    expect_violation(conn, WORK_ORDER, params)


def test_unlocked_blocks_cannot_be_null(conn: Connection) -> None:
    as_tenant(conn, TA)
    stmt = (
        "INSERT INTO work_order (tenant_id, installation_id, type, status, "
        "involves_refrigerant, has_checklist, created_by, unlocked_blocks) "
        "VALUES (:t, :i, 'preventive', 'pending', false, false, :by, NULL)"
    )
    expect_violation(conn, stmt, {"t": TA, "i": IA, "by": UA})


def test_all_valid_enum_values_are_accepted(conn: Connection) -> None:
    as_tenant(conn, TA)
    n = 0
    for typ in ("preventive", "corrective", "installation"):
        n += 1
        conn.execute(text(WORK_ORDER), _wo(id=f"00000000-0000-0000-0000-000000a1{n:04}", type=typ))
    for status in (
        "pending",
        "assigned",
        "in_progress",
        "pending_approval",
        "completed",
        "cancelled",
    ):
        n += 1
        conn.execute(
            text(WORK_ORDER), _wo(id=f"00000000-0000-0000-0000-000000a1{n:04}", status=status)
        )
    for crit in ("low", "medium", "high"):
        n += 1
        conn.execute(text(WORK_ORDER), _wo(id=f"00000000-0000-0000-0000-000000a1{n:04}", crit=crit))
    n += 1
    conn.execute(
        text(WORK_ORDER),
        _wo(
            id=f"00000000-0000-0000-0000-000000a1{n:04}",
            blocks="{photos,measurements,observations,materials}",
            reason="x" * 2000,
            desc="x" * 5000,
        ),
    )


@pytest.mark.parametrize("position", [0, -1])
def test_wo_equipment_position_must_be_positive(conn: Connection, position: int) -> None:
    """Equipo e instalación válidos: lo único que falla es el CHECK de position."""
    as_tenant(conn, TA)
    conn.execute(text(WORK_ORDER), _wo())
    err = expect_violation(
        conn,
        WO_EQUIPMENT,
        _woe(id="00000000-0000-0000-0000-00000e0a0f02", w=_wo()["id"], pos=position),
    )
    assert err.orig is not None
    assert err.orig.diag.constraint_name == "wo_equipment_position_positive"  # type: ignore[attr-defined]


def test_wo_equipment_unique_per_work_order_and_equipment(conn: Connection) -> None:
    as_tenant(conn, TA)
    err = expect_violation(
        conn, WO_EQUIPMENT, _woe(id="00000000-0000-0000-0000-00000e0a0f03", pos=2)
    )
    assert "unique" in str(err.orig).lower()


# --- FKs compuestas -------------------------------------------------------------------------


def test_wo_equipment_with_equipment_of_another_installation_fails(conn: Connection) -> None:
    """EA2 es de la instalación IA2; la OT WA es de IA."""
    as_tenant(conn, TA)
    err = expect_violation(
        conn, WO_EQUIPMENT, _woe(id="00000000-0000-0000-0000-00000e0a0f04", e=EA2, pos=2)
    )
    assert "foreign key" in str(err.orig).lower()


def test_wo_equipment_with_installation_different_from_work_order_fails(conn: Connection) -> None:
    """Equipo e instalación coherentes entre sí (IA2), pero la OT es de IA."""
    as_tenant(conn, TA)
    err = expect_violation(
        conn, WO_EQUIPMENT, _woe(id="00000000-0000-0000-0000-00000e0a0f05", e=EA2, i=IA2, pos=2)
    )
    assert "foreign key" in str(err.orig).lower()


def test_wo_equipment_with_equipment_of_same_installation_is_accepted(conn: Connection) -> None:
    as_tenant(conn, TA)
    # Mismo equipo en otra OT de la misma instalación: permitido (historial por equipo).
    conn.execute(text(WORK_ORDER), _wo())
    conn.execute(
        text(WO_EQUIPMENT),
        _woe(id="00000000-0000-0000-0000-00000e0a0f06", w=_wo()["id"]),
    )


def test_work_order_with_installation_of_another_tenant_fails(conn: Connection) -> None:
    as_tenant(conn, TA)
    err = expect_violation(conn, WORK_ORDER, _wo(i=IB))
    assert "foreign key" in str(err.orig).lower()


@pytest.mark.parametrize("column", ["by", "tech"])
def test_work_order_with_user_of_another_tenant_fails(conn: Connection, column: str) -> None:
    as_tenant(conn, TA)
    if column == "by":
        err = expect_violation(conn, WORK_ORDER, _wo(by=UB))
    else:
        stmt = (
            "INSERT INTO work_order (tenant_id, installation_id, type, status, "
            "assigned_technician_id, involves_refrigerant, has_checklist, created_by) "
            "VALUES (:t, :i, 'preventive', 'assigned', :u, false, false, :by)"
        )
        err = expect_violation(conn, stmt, {"t": TA, "i": IA, "u": UB, "by": UA})
    assert "foreign key" in str(err.orig).lower()


def test_wo_equipment_with_work_order_of_another_tenant_fails(conn: Connection) -> None:
    as_tenant(conn, TA)
    err = expect_violation(
        conn, WO_EQUIPMENT, _woe(id="00000000-0000-0000-0000-00000e0a0f07", w=WB, e=EB, i=IB)
    )
    assert "foreign key" in str(err.orig).lower()


# --- RLS ------------------------------------------------------------------------------------


def test_connected_as_aeris_app(conn: Connection) -> None:
    assert conn.execute(text("SELECT current_user")).scalar_one() == "aeris_app"


def test_without_tenant_context_nothing_is_visible(conn: Connection) -> None:
    for table in TABLES:
        assert count(conn, table) == 0, table


def test_each_tenant_sees_only_its_rows(conn: Connection) -> None:
    as_tenant(conn, TA)
    assert conn.execute(text("SELECT id::text FROM work_order")).scalar_one() == WA
    assert conn.execute(text("SELECT tenant_id::text FROM wo_equipment")).scalar_one() == TA
    as_tenant(conn, TB)
    assert conn.execute(text("SELECT id::text FROM work_order")).scalar_one() == WB
    assert conn.execute(text("SELECT tenant_id::text FROM wo_equipment")).scalar_one() == TB


def test_app_cannot_insert_for_another_tenant(conn: Connection) -> None:
    as_tenant(conn, TA)
    stmts = (
        (WORK_ORDER, _wo(t=TB, i=IB, by=UB)),
        (WO_EQUIPMENT, _woe(id="00000000-0000-0000-0000-00000e0a0f08", t=TB, w=WB, e=EB, i=IB)),
    )
    for stmt, params in stmts:
        with pytest.raises(ProgrammingError) as exc, conn.begin_nested():
            conn.execute(text(stmt), params)
        assert "row-level security" in str(exc.value.orig)


def test_insert_without_tenant_context_fails(conn: Connection) -> None:
    with pytest.raises(ProgrammingError) as exc, conn.begin_nested():
        conn.execute(text(WORK_ORDER), _wo())
    assert "row-level security" in str(exc.value.orig)


def test_update_does_not_reach_other_tenant_rows(conn: Connection) -> None:
    as_tenant(conn, TA)
    result = conn.execute(
        text("UPDATE work_order SET status = 'cancelled' WHERE id = :id"), {"id": WB}
    )
    assert result.rowcount == 0


def test_rls_enabled_forced_and_policy_scoped(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    with engine.connect() as conn:
        for table in TABLES:
            rls, force = conn.execute(
                text(
                    "SELECT relrowsecurity, relforcerowsecurity FROM pg_class "
                    "WHERE oid = CAST(:t AS regclass)"
                ),
                {"t": f"public.{table}"},
            ).one()
            assert rls and force, table
            pol = conn.execute(
                text("SELECT policyname, roles::text FROM pg_policies WHERE tablename = :t"),
                {"t": table},
            ).all()
            assert [p[0] for p in pol] == ["tenant_isolation"], table
            assert "aeris_app" in pol[0][1] and "aeris_owner" in pol[0][1]
    engine.dispose()


# --- Permisos -------------------------------------------------------------------------------


def test_app_can_update_only_transition_columns(conn: Connection) -> None:
    as_tenant(conn, TA)
    conn.execute(
        text(
            "UPDATE work_order SET status = 'assigned', assigned_technician_id = :u, "
            "scheduled_date = current_date, assigned_at = now(), started_at = now(), "
            "submitted_at = now(), closed_at = now(), unlocked_blocks = ARRAY['photos'] "
            "WHERE id = :id"
        ),
        {"u": UA, "id": WA},
    )
    assert conn.execute(text("SELECT status FROM work_order")).scalar_one() == "assigned"


@pytest.mark.parametrize(
    "assignment",
    [
        "installation_id = '00000000-0000-0000-0000-0000000100a2'",
        "type = 'corrective'",
        "created_by = '00000000-0000-0000-0000-0000000a00a1'",
        "tenant_id = '00000000-0000-0000-0000-00000000000b'",
        "id = gen_random_uuid()",
        "reason = 'otro'",
        "description = 'otra'",
        "criticality = 'high'",
        "involves_refrigerant = true",
        "has_checklist = false",
        "created_at = now()",
        "updated_at = now()",
    ],
)
def test_app_cannot_update_immutable_columns(conn: Connection, assignment: str) -> None:
    as_tenant(conn, TA)
    expect_no_privilege(conn, f"UPDATE work_order SET {assignment} WHERE id = '{WA}'")


def test_app_cannot_delete_or_truncate(conn: Connection) -> None:
    as_tenant(conn, TA)
    for table in TABLES:
        expect_no_privilege(conn, f"DELETE FROM {table}")
        expect_no_privilege(conn, f"TRUNCATE {table}")


def test_app_cannot_update_wo_equipment(conn: Connection) -> None:
    as_tenant(conn, TA)
    expect_no_privilege(conn, "UPDATE wo_equipment SET position = 2")
    expect_no_privilege(conn, "UPDATE wo_equipment SET equipment_id = equipment_id")


def test_exact_privileges_per_role(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    privs = ("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER")
    with engine.connect() as conn:
        for table in TABLES:
            granted = {
                p
                for p in privs
                if conn.execute(
                    text("SELECT has_table_privilege('aeris_app', :t, :p)"),
                    {"t": f"public.{table}", "p": p},
                ).scalar_one()
            }
            assert granted == {"SELECT", "INSERT"}, table  # UPDATE solo por columnas
            for role in ("aeris_auth", "public"):
                for p in privs:
                    assert not conn.execute(
                        text("SELECT has_table_privilege(:r, :t, :p)"),
                        {"r": role, "t": f"public.{table}", "p": p},
                    ).scalar_one(), (role, table, p)
            cols = conn.execute(
                text(
                    "SELECT grantee, column_name, privilege_type "
                    "FROM information_schema.column_privileges "
                    "WHERE table_name = :t AND grantee NOT IN ('aeris_owner')"
                ),
                {"t": table},
            ).all()
            assert {g for g, _, _ in cols} == {"aeris_app"}, table
            updatable = {c for _, c, p in cols if p == "UPDATE"}
            assert updatable == (UPDATABLE if table == "work_order" else set()), table
    engine.dispose()


def test_auth_role_has_no_access(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    with engine.connect() as conn:
        for table in TABLES:
            # DELETE no existe a nivel de columna: se comprueba con has_table_privilege.
            for priv in ("SELECT", "INSERT", "UPDATE"):
                assert not conn.execute(
                    text("SELECT has_any_column_privilege('aeris_auth', :t, :p)"),
                    {"t": f"public.{table}", "p": priv},
                ).scalar_one(), (table, priv)
            assert not conn.execute(
                text("SELECT has_table_privilege('aeris_auth', :t, 'DELETE')"),
                {"t": f"public.{table}"},
            ).scalar_one(), (table, "DELETE")
    engine.dispose()
