"""customer, installation y equipment (migración 0004) en la base de datos.

SQL directo como aeris_app (la API) y aeris_owner (migraciones). Datos ficticios.
"""

from collections.abc import Iterator

import pytest
from sqlalchemy import Connection, Engine, create_engine, text
from sqlalchemy.exc import IntegrityError, ProgrammingError

from tests.conftest import MigratedDb

TA = "00000000-0000-0000-0000-00000000000a"
TB = "00000000-0000-0000-0000-00000000000b"
CA = "00000000-0000-0000-0000-0000000c00a1"  # cliente de A
CB = "00000000-0000-0000-0000-0000000c00b1"  # cliente de B
IA = "00000000-0000-0000-0000-0000000100a1"  # instalación de A
IB = "00000000-0000-0000-0000-0000000100b1"  # instalación de B
EA = "00000000-0000-0000-0000-0000000e00a1"  # equipo de A
EB = "00000000-0000-0000-0000-0000000e00b1"  # equipo de B

TABLES = ("customer", "installation", "equipment")

CUSTOMER = (
    "INSERT INTO customer (id, tenant_id, type, name, tax_id, report_language) "
    "VALUES (:id, :t, :type, :name, :tax, :lang)"
)
INSTALLATION = (
    "INSERT INTO installation (id, tenant_id, customer_id, name, address_line, building_use) "
    "VALUES (:id, :t, :c, :name, 'Calle Falsa 1', :use)"
)
EQUIPMENT = (
    "INSERT INTO equipment (id, tenant_id, installation_id, typology) VALUES (:id, :t, :i, :typ)"
)


def _customer(**kw: object) -> dict[str, object]:
    base: dict[str, object] = {
        "id": "00000000-0000-0000-0000-0000000c0f01",
        "t": TA,
        "type": "company",
        "name": "Cliente de prueba",
        "tax": "B00000001",
        "lang": "es",
    }
    return base | kw


def _installation(**kw: object) -> dict[str, object]:
    base: dict[str, object] = {
        "id": "00000000-0000-0000-0000-0000000100f1",
        "t": TA,
        "c": CA,
        "name": "Sede",
        "use": "commercial",
    }
    return base | kw


def _equipment(**kw: object) -> dict[str, object]:
    base: dict[str, object] = {
        "id": "00000000-0000-0000-0000-0000000e00f1",
        "t": TA,
        "i": IA,
        "typ": "wall_split",
    }
    return base | kw


@pytest.fixture(scope="module")
def seeded(migrated_db: MigratedDb) -> MigratedDb:
    """Dos empresas, cada una con cliente, instalación y equipo (creados como aeris_owner)."""
    engine = create_engine(migrated_db.owner_url)
    for t, c, i, e, tax in ((TA, CA, IA, EA, "A1"), (TB, CB, IB, EB, "B1")):
        with engine.begin() as conn:
            conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": t})
            conn.execute(
                text("INSERT INTO tenant (id, name, tax_id) VALUES (:t, 'Empresa', :tax)"),
                {"t": t, "tax": f"TAX-{tax}"},
            )
            conn.execute(
                text(CUSTOMER),
                _customer(id=c, t=t, tax=f"NIF-{tax}", name=f"Cliente {tax}"),
            )
            conn.execute(text(INSTALLATION), _installation(id=i, t=t, c=c))
            conn.execute(text(EQUIPMENT), _equipment(id=e, t=t, i=i))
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
    """Ejecuta dentro de un savepoint y espera una violación de restricción."""
    with pytest.raises(IntegrityError) as exc, conn.begin_nested():
        conn.execute(text(stmt), params)
    return exc.value


# --- RLS -----------------------------------------------------------------------------------


def test_connected_as_aeris_app(conn: Connection) -> None:
    assert conn.execute(text("SELECT current_user")).scalar_one() == "aeris_app"


def test_without_tenant_context_nothing_is_visible(conn: Connection) -> None:
    for table in TABLES:
        assert count(conn, table) == 0, table


def test_each_tenant_sees_only_its_rows(conn: Connection) -> None:
    as_tenant(conn, TA)
    for table in TABLES:
        assert count(conn, table) == 1, table
    assert conn.execute(text("SELECT id::text FROM customer")).scalar_one() == CA
    as_tenant(conn, TB)
    assert conn.execute(text("SELECT id::text FROM equipment")).scalar_one() == EB


def test_app_cannot_insert_for_another_tenant(conn: Connection) -> None:
    as_tenant(conn, TA)
    stmts = (
        (CUSTOMER, _customer(t=TB, id="00000000-0000-0000-0000-0000000c0f02")),
        (INSTALLATION, _installation(t=TB, c=CB, id="00000000-0000-0000-0000-0000000100f2")),
        (EQUIPMENT, _equipment(t=TB, i=IB, id="00000000-0000-0000-0000-0000000e00f2")),
    )
    for stmt, params in stmts:
        with pytest.raises(ProgrammingError) as exc, conn.begin_nested():
            conn.execute(text(stmt), params)
        assert "row-level security" in str(exc.value.orig)  # WITH CHECK


def test_insert_without_tenant_context_fails(conn: Connection) -> None:
    with pytest.raises(ProgrammingError) as exc, conn.begin_nested():
        conn.execute(text(CUSTOMER), _customer())
    assert "row-level security" in str(exc.value.orig)


def test_app_inserts_in_its_own_tenant_and_defaults_apply(conn: Connection) -> None:
    as_tenant(conn, TA)
    conn.execute(text(CUSTOMER), _customer())
    conn.execute(text(INSTALLATION), _installation())
    conn.execute(text(EQUIPMENT), _equipment())
    assert count(conn, "equipment") == 2
    row = conn.execute(
        text("SELECT periodicity_months, created_at IS NOT NULL FROM equipment WHERE id = :id"),
        {"id": _equipment()["id"]},
    ).one()
    assert row == (6, True)


def test_owner_works_like_other_tables(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.owner_url)
    with engine.connect() as conn:
        assert count(conn, "customer") == 0  # FORCE RLS: sin contexto, ni el propietario ve filas
        as_tenant(conn, TA)
        assert count(conn, "customer") == 1
        conn.rollback()
    engine.dispose()


# --- FKs compuestas -------------------------------------------------------------------------


def test_installation_with_customer_of_another_tenant_fails(conn: Connection) -> None:
    as_tenant(conn, TA)
    err = expect_violation(conn, INSTALLATION, _installation(c=CB))
    assert "foreign key" in str(err.orig).lower()


def test_equipment_with_installation_of_another_tenant_fails(conn: Connection) -> None:
    as_tenant(conn, TA)
    err = expect_violation(conn, EQUIPMENT, _equipment(i=IB))
    assert "foreign key" in str(err.orig).lower()


def test_foreign_keys_are_composite_and_restrict(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    with engine.connect() as conn:
        rows = conn.execute(
            text(
                "SELECT conrelid::regclass::text, pg_get_constraintdef(oid) FROM pg_constraint "
                "WHERE contype = 'f' AND conrelid::regclass::text IN "
                "('installation', 'equipment')"
            )
        ).all()
    engine.dispose()
    defs = {t: d for t, d in rows if "(tenant_id, " in d and "REFERENCES" in d}
    assert "REFERENCES customer(tenant_id, id)" in defs["installation"]
    assert "REFERENCES installation(tenant_id, id)" in defs["equipment"]
    assert all("ON DELETE RESTRICT" in d for _, d in rows)


# --- CHECKs ---------------------------------------------------------------------------------


def test_company_requires_tax_id_individual_does_not(conn: Connection) -> None:
    as_tenant(conn, TA)
    expect_violation(conn, CUSTOMER, _customer(tax=None))
    expect_violation(conn, CUSTOMER, _customer(tax="   "))
    conn.execute(text(CUSTOMER), _customer(type="individual", tax=None))


def test_individual_with_blank_tax_id_fails(conn: Connection) -> None:
    as_tenant(conn, TA)
    expect_violation(conn, CUSTOMER, _customer(type="individual", tax=""))


@pytest.mark.parametrize(
    ("stmt", "params"),
    [
        (CUSTOMER, _customer(type="other")),
        (CUSTOMER, _customer(lang="fr")),
        (CUSTOMER, _customer(name="   ")),
        (CUSTOMER, _customer(name="x" * 201)),
        (INSTALLATION, _installation(use="agricultural")),
        (INSTALLATION, _installation(name=" ")),
        (INSTALLATION, _installation(name="x" * 201)),
        (EQUIPMENT, _equipment(typ="boiler")),
    ],
)
def test_invalid_values_fail(conn: Connection, stmt: str, params: dict[str, object]) -> None:
    as_tenant(conn, TA)
    expect_violation(conn, stmt, params)


def test_installation_blank_address_and_long_texts_fail(conn: Connection) -> None:
    as_tenant(conn, TA)
    base = (
        "INSERT INTO installation (tenant_id, customer_id, name, address_line, building_use"
        "{extra}) VALUES (:t, :c, 'S', {addr}, 'other'{val})"
    )
    blank = base.format(extra="", addr="'  '", val="")
    expect_violation(conn, blank, {"t": TA, "c": CA})
    long_notes = base.format(extra=", access_notes", addr="'Calle 1'", val=", :v")
    expect_violation(conn, long_notes, {"t": TA, "c": CA, "v": "x" * 2001})


@pytest.mark.parametrize("months", [0, -1])
def test_periodicity_must_be_positive(conn: Connection, months: int) -> None:
    as_tenant(conn, TA)
    stmt = (
        "INSERT INTO equipment (tenant_id, installation_id, typology, periodicity_months) "
        "VALUES (:t, :i, 'ducted', :m)"
    )
    expect_violation(conn, stmt, {"t": TA, "i": IA, "m": months})


def test_periodicity_cannot_be_null(conn: Connection) -> None:
    as_tenant(conn, TA)
    stmt = (
        "INSERT INTO equipment (tenant_id, installation_id, typology, periodicity_months) "
        "VALUES (:t, :i, 'ducted', NULL)"
    )
    expect_violation(conn, stmt, {"t": TA, "i": IA})


def test_all_typologies_building_uses_and_types_are_accepted(conn: Connection) -> None:
    as_tenant(conn, TA)
    for n, typ in enumerate(
        (
            *("wall_split", "cassette", "ducted", "multisplit_vrv", "fancoil"),
            *("chiller", "ahu", "rooftop", "other"),
        )
    ):
        conn.execute(
            text(EQUIPMENT), _equipment(id=f"00000000-0000-0000-0000-0000000e0{n:03}", typ=typ)
        )
    for n, use in enumerate(("residential", "commercial", "industrial", "other")):
        conn.execute(
            text(INSTALLATION),
            _installation(id=f"00000000-0000-0000-0000-00000001{n:04}", use=use),
        )
    conn.execute(
        text(CUSTOMER),
        _customer(id="00000000-0000-0000-0000-0000000c0f09", tax="B2", lang="en"),
    )


# --- UNIQUE (tenant_id, tax_id) -------------------------------------------------------------


def test_tax_id_is_unique_per_tenant_without_leaking_the_value(conn: Connection) -> None:
    as_tenant(conn, TA)
    err = expect_violation(
        conn,
        CUSTOMER,
        _customer(id="00000000-0000-0000-0000-0000000c0f03", tax="NIF-A1"),
    )
    # La API debe mapear por nombre de restricción, nunca con el texto del error (lleva el valor).
    assert err.orig is not None
    assert err.orig.diag.constraint_name == "customer_tenant_tax_id_key"  # type: ignore[attr-defined]


def test_same_tax_id_in_another_tenant_is_allowed(conn: Connection) -> None:
    as_tenant(conn, TB)
    conn.execute(
        text(CUSTOMER),
        _customer(id="00000000-0000-0000-0000-0000000c0f04", t=TB, tax="NIF-A1"),
    )


def test_several_customers_without_tax_id_are_allowed(conn: Connection) -> None:
    as_tenant(conn, TA)
    for n in (5, 6):
        conn.execute(
            text(CUSTOMER),
            _customer(id=f"00000000-0000-0000-0000-0000000c0f0{n}", type="individual", tax=None),
        )


# --- Permisos -------------------------------------------------------------------------------


def test_app_cannot_update_delete_or_truncate(conn: Connection) -> None:
    as_tenant(conn, TA)
    for table in TABLES:
        for stmt in (
            f"UPDATE {table} SET tenant_id = tenant_id",
            f"DELETE FROM {table}",
            f"TRUNCATE {table}",
        ):
            with pytest.raises(ProgrammingError) as exc, conn.begin_nested():
                conn.execute(text(stmt))
            assert "InsufficientPrivilege" in type(exc.value.orig).__name__, stmt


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
            assert granted == {"SELECT", "INSERT"}, table
            acl = conn.execute(
                text(
                    "SELECT coalesce(grantee::regrole::text, 'PUBLIC'), privilege_type "
                    "FROM pg_class c, aclexplode(c.relacl) "
                    "WHERE c.oid = CAST(:t AS regclass) AND grantee <> c.relowner"
                ),
                {"t": f"public.{table}"},
            ).all()
            # Solo aeris_app, y solo SELECT e INSERT (aeris_owner es el propietario).
            assert sorted(acl) == [("aeris_app", "INSERT"), ("aeris_app", "SELECT")], table
            for role in ("aeris_auth", "public"):
                for p in privs:
                    assert not conn.execute(
                        text("SELECT has_table_privilege(:r, :t, :p)"),
                        {"r": role, "t": f"public.{table}", "p": p},
                    ).scalar_one(), (role, table, p)
            # Ni siquiera por columna.
            cols = conn.execute(
                text(
                    "SELECT count(*) FROM information_schema.column_privileges "
                    "WHERE table_name = :t AND grantee NOT IN ('aeris_owner', 'aeris_app')"
                ),
                {"t": table},
            ).scalar_one()
            assert cols == 0, table
    engine.dispose()


def test_public_has_no_access(seeded: MigratedDb) -> None:
    """Un rol cualquiera sin permisos concedidos no puede leer las tablas."""
    role = f"probe_{seeded.database}"
    admin = create_engine(seeded.admin_url, isolation_level="AUTOCOMMIT")
    with admin.connect() as conn:
        conn.execute(text(f"CREATE ROLE {role} LOGIN PASSWORD 'probe-only'"))
        # CONNECT y USAGE del esquema, para que solo cuente el permiso sobre las tablas (PUBLIC).
        conn.execute(text(f'GRANT CONNECT ON DATABASE "{seeded.database}" TO {role}'))
        conn.execute(text(f"GRANT USAGE ON SCHEMA public TO {role}"))
    try:
        probe = create_engine(seeded.admin_url.set(username=role, password="probe-only"))
        with probe.connect() as conn:
            for table in TABLES:
                with pytest.raises(ProgrammingError) as exc, conn.begin_nested():
                    conn.execute(text(f"SELECT 1 FROM {table}"))
                assert "InsufficientPrivilege" in type(exc.value.orig).__name__, table
                assert table in str(exc.value.orig)  # falla por la tabla, no por el esquema
        probe.dispose()
    finally:
        with admin.connect() as conn:
            conn.execute(text(f"DROP OWNED BY {role}"))
            conn.execute(text(f"DROP ROLE {role}"))
        admin.dispose()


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


def test_pii_columns_are_commented(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    with engine.connect() as conn:
        rows = conn.execute(
            text(
                "SELECT c.relname, a.attname, col_description(c.oid, a.attnum) "
                "FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid "
                "WHERE c.relname IN ('customer', 'installation') AND a.attnum > 0"
            )
        ).all()
    engine.dispose()
    pii = {(t, c) for t, c, d in rows if d and d.startswith("PII")}
    assert {
        ("customer", "name"),
        ("customer", "tax_id"),
        ("customer", "contact_name"),
        ("customer", "contact_phone"),
        ("customer", "contact_email"),
        ("installation", "contact_name"),
        ("installation", "contact_phone"),
        ("installation", "address_line"),
    } <= pii


def test_updated_at_trigger_exists(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.owner_url)
    with engine.begin() as conn:  # transacción 1: lectura inicial
        as_tenant(conn, TA)
        before = conn.execute(
            text("SELECT updated_at FROM equipment WHERE id = :id"), {"id": EA}
        ).scalar_one()
    with engine.begin() as conn:  # transacción 2: now() distinto del de la inserción
        as_tenant(conn, TA)
        conn.execute(text("SELECT pg_sleep(0.05)"))
        conn.execute(text("UPDATE equipment SET location = 'Azotea' WHERE id = :id"), {"id": EA})
        after = conn.execute(
            text("SELECT updated_at FROM equipment WHERE id = :id"), {"id": EA}
        ).scalar_one()
        names = {
            r[0]
            for r in conn.execute(
                text(
                    "SELECT tgname FROM pg_trigger WHERE NOT tgisinternal "
                    "AND tgrelid::regclass::text IN ('customer', 'installation', 'equipment')"
                )
            )
        }
    engine.dispose()
    assert after > before
    assert names == {f"{t}_set_updated_at" for t in TABLES}
