"""wo_report y work_order.approved_by (migración 0011) en la base de datos.

SQL directo como aeris_app (la API) y aeris_owner (migraciones). Datos ficticios. wo_report es de
solo inserción; `approved_by` se rellena con UPDATE por columna y admite NULL.
"""

import hashlib
import uuid
from collections.abc import Iterator
from datetime import UTC, datetime

import pytest
from sqlalchemy import Connection, Engine, create_engine, text
from sqlalchemy.exc import IntegrityError, ProgrammingError

from aeris.models import WoReport
from tests.conftest import MigratedDb

TA = "00000000-0000-0000-0000-00000000000a"
TB = "00000000-0000-0000-0000-00000000000b"
CA = "00000000-0000-0000-0000-0000000c00a1"
CB = "00000000-0000-0000-0000-0000000c00b1"
IA = "00000000-0000-0000-0000-0000000100a1"
IB = "00000000-0000-0000-0000-0000000100b1"
UA = "00000000-0000-0000-0000-0000000a00a1"
UB = "00000000-0000-0000-0000-0000000a00b1"
WA = "00000000-0000-0000-0000-000000a000a1"
WA2 = "00000000-0000-0000-0000-000000a000a2"
WB = "00000000-0000-0000-0000-000000a000b1"

COLUMNS = {
    "id",
    "tenant_id",
    "work_order_id",
    "kind",
    "storage_key",
    "sha256",
    "size_bytes",
    "generated_at",
    "generated_by",
    "created_at",
    "updated_at",
}
MAX_BYTES = 52_428_800
GENERATED = datetime(2026, 11, 25, 10, 0, 0, tzinfo=UTC)

INSERT = (
    "INSERT INTO wo_report (id, tenant_id, work_order_id, kind, storage_key, sha256, size_bytes, "
    "generated_at, generated_by) VALUES (:id, :t, :w, :kind, :key, :sha, :size, :at, :u)"
)


def report(**kw: object) -> dict[str, object]:
    """Fila válida (empresa A, OT WA); la clave y el hash salen del id salvo que se pasen."""
    new_id = str(kw.pop("id", uuid.uuid4()))
    tenant = str(kw.get("t", TA))
    base: dict[str, object] = {
        "id": new_id,
        "t": tenant,
        "w": WA,
        "kind": "final",
        "key": f"{tenant}/reports/{new_id}.pdf",
        "sha": hashlib.sha256(new_id.encode()).hexdigest(),
        "size": 250_000,
        "at": GENERATED,
        "u": UA if tenant == TA else UB,
    }
    return base | kw


@pytest.fixture(scope="module")
def seeded(migrated_db: MigratedDb) -> MigratedDb:
    """Dos empresas con una OT cada una (la A con dos), sin informes."""
    engine = create_engine(migrated_db.owner_url)
    plan = ((TA, CA, IA, UA, (WA, WA2), "A"), (TB, CB, IB, UB, (WB,), "B"))
    for t, c, inst, u, orders, tag in plan:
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
            for wo in orders:
                conn.execute(
                    text(
                        "INSERT INTO work_order (id, tenant_id, installation_id, type, status, "
                        "involves_refrigerant, has_checklist, created_by) VALUES (:id, :t, :i, "
                        "'preventive', 'pending_approval', false, true, :u)"
                    ),
                    {"id": wo, "t": t, "i": inst, "u": u},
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


def count(conn: Connection) -> int:
    return int(conn.execute(text("SELECT count(*) FROM wo_report")).scalar_one())


def expect_violation(conn: Connection, params: dict[str, object]) -> IntegrityError:
    with pytest.raises(IntegrityError) as exc, conn.begin_nested():
        conn.execute(text(INSERT), params)
    return exc.value


def constraint(err: IntegrityError) -> str | None:
    assert err.orig is not None
    return err.orig.diag.constraint_name  # type: ignore[attr-defined,no-any-return]


def expect_no_privilege(conn: Connection, stmt: str) -> None:
    with pytest.raises(ProgrammingError) as exc, conn.begin_nested():
        conn.execute(text(stmt))
    assert "InsufficientPrivilege" in type(exc.value.orig).__name__, stmt


# --- wo_report: estructura ------------------------------------------------------------------


def test_table_and_columns_exist(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    with engine.connect() as c:
        rows = c.execute(
            text(
                "SELECT column_name, data_type, is_nullable FROM information_schema.columns "
                "WHERE table_schema = 'public' AND table_name = 'wo_report'"
            )
        ).all()
    engine.dispose()
    assert {r[0] for r in rows} == COLUMNS
    for name, _, nullable in rows:
        assert nullable == "NO", name


def test_model_maps_the_same_columns() -> None:
    assert {c.name for c in WoReport.__table__.columns} == COLUMNS


def test_valid_report_is_accepted(conn: Connection) -> None:
    as_tenant(conn, TA)
    conn.execute(text(INSERT), report())
    assert count(conn) == 1


@pytest.mark.parametrize("size", [1, MAX_BYTES])
def test_size_limits_are_accepted(conn: Connection, size: int) -> None:
    as_tenant(conn, TA)
    conn.execute(text(INSERT), report(size=size))


@pytest.mark.parametrize(
    ("override", "name"),
    [
        ({"kind": "provisional"}, "wo_report_kind_valid"),
        ({"sha": "A" * 64}, "wo_report_sha256_format"),
        ({"sha": "a" * 63}, "wo_report_sha256_format"),
        ({"size": 0}, "wo_report_size_range"),
        ({"size": MAX_BYTES + 1}, "wo_report_size_range"),
    ],
)
def test_check_constraints_reject_bad_values(
    conn: Connection, override: dict[str, object], name: str
) -> None:
    as_tenant(conn, TA)
    assert constraint(expect_violation(conn, report(**override))) == name


@pytest.mark.parametrize(
    "key",
    [f"{TB}/reports/x.pdf", "reports/x.pdf", f"{TA}/" + "a" * 300],  # ajena, sin prefijo, larga
)
def test_storage_key_must_start_with_the_tenant_and_be_short(conn: Connection, key: str) -> None:
    as_tenant(conn, TA)
    assert constraint(expect_violation(conn, report(key=key))) == "wo_report_storage_key_valid"


def test_one_final_report_per_work_order(conn: Connection) -> None:
    as_tenant(conn, TA)
    conn.execute(text(INSERT), report())
    err = expect_violation(conn, report())
    assert constraint(err) == "wo_report_tenant_work_order_kind_key"
    conn.execute(text(INSERT), report(w=WA2))  # otra OT, sin problema


def test_storage_key_is_unique(conn: Connection) -> None:
    as_tenant(conn, TA)
    first = report()
    conn.execute(text(INSERT), first)
    err = expect_violation(conn, report(w=WA2, key=first["key"]))
    assert constraint(err) == "wo_report_storage_key_key"


# --- wo_report: aislamiento y claves --------------------------------------------------------


def test_each_tenant_sees_only_its_reports(conn: Connection) -> None:
    as_tenant(conn, TA)
    conn.execute(text(INSERT), report())
    as_tenant(conn, TB)
    conn.execute(text(INSERT), report(t=TB, w=WB))
    assert count(conn) == 1
    as_tenant(conn, TA)
    assert count(conn) == 1


def test_tenant_cannot_insert_a_row_of_another_tenant(conn: Connection) -> None:
    as_tenant(conn, TB)
    with pytest.raises(ProgrammingError) as exc, conn.begin_nested():
        conn.execute(text(INSERT), report())  # tenant_id = A con sesión de B
    assert "row-level security" in str(exc.value.orig)


def test_no_tenant_context_sees_nothing_and_cannot_insert(conn: Connection) -> None:
    as_tenant(conn, TA)
    conn.execute(text(INSERT), report())
    as_tenant(conn, "")
    assert count(conn) == 0
    with pytest.raises(ProgrammingError), conn.begin_nested():
        conn.execute(text(INSERT), report())


def test_work_order_of_another_tenant_is_rejected_by_the_composite_fk(conn: Connection) -> None:
    as_tenant(conn, TA)
    assert constraint(expect_violation(conn, report(w=WB))) == "wo_report_work_order_fk"


def test_generator_of_another_tenant_is_rejected_by_the_composite_fk(conn: Connection) -> None:
    as_tenant(conn, TA)
    assert constraint(expect_violation(conn, report(u=UB))) == "wo_report_generated_by_fk"


# --- wo_report: permisos --------------------------------------------------------------------


@pytest.mark.parametrize(
    "stmt",
    [
        "UPDATE wo_report SET sha256 = sha256",
        "UPDATE wo_report SET storage_key = storage_key",
        "DELETE FROM wo_report",
        "TRUNCATE wo_report",
    ],
)
def test_app_cannot_update_delete_or_truncate(conn: Connection, stmt: str) -> None:
    as_tenant(conn, TA)
    expect_no_privilege(conn, stmt)


def test_public_and_auth_have_no_access_and_app_only_select_insert(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    with engine.connect() as c:

        def has(role: str, priv: str) -> bool:
            return bool(
                c.execute(
                    text("SELECT has_table_privilege(:r, 'public.wo_report', :p)"),
                    {"r": role, "p": priv},
                ).scalar_one()
            )

        for role in ("aeris_auth", "public"):
            for priv in ("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"):
                assert not has(role, priv), (role, priv)
        assert has("aeris_app", "SELECT") and has("aeris_app", "INSERT")
        for priv in ("UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER"):
            assert not has("aeris_app", priv), priv
        flags = c.execute(
            text(
                "SELECT relrowsecurity, relforcerowsecurity FROM pg_class "
                "WHERE oid = 'public.wo_report'::regclass"
            )
        ).one()
    engine.dispose()
    assert tuple(flags) == (True, True)


def test_work_order_with_report_cannot_be_deleted(seeded: MigratedDb) -> None:
    owner = create_engine(seeded.owner_url)
    params = report(w=WA2, id=str(uuid.uuid4()))
    with owner.begin() as c:
        c.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TA})
        c.execute(text(INSERT), params)
    with owner.connect() as c, pytest.raises(IntegrityError) as exc:
        c.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TA})
        c.execute(text("DELETE FROM work_order WHERE id = :w"), {"w": WA2})
    assert constraint(exc.value) == "wo_report_work_order_fk"
    with owner.begin() as c:  # limpieza como propietario: aeris_app no puede borrar
        c.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TA})
        c.execute(text("DELETE FROM wo_report WHERE id = :i"), {"i": params["id"]})
    owner.dispose()


# --- work_order.approved_by -----------------------------------------------------------------


def test_approved_by_is_nullable_and_unconstrained_by_status(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    with engine.connect() as c:
        nullable = c.execute(
            text(
                "SELECT is_nullable FROM information_schema.columns WHERE table_name = "
                "'work_order' AND column_name = 'approved_by'"
            )
        ).scalar_one()
        checks = [
            r[0]
            for r in c.execute(
                text(
                    "SELECT pg_get_constraintdef(oid) FROM pg_constraint "
                    "WHERE contype = 'c' AND conrelid = 'public.work_order'::regclass"
                )
            )
        ]
    engine.dispose()
    assert nullable == "YES"
    assert not any("approved_by" in d for d in checks)  # sin CHECK (backlog)


def test_app_can_set_approved_by_with_a_user_of_its_tenant(conn: Connection) -> None:
    as_tenant(conn, TA)
    updated = conn.execute(
        text("UPDATE work_order SET approved_by = :u WHERE id = :w"), {"u": UA, "w": WA}
    )
    assert updated.rowcount == 1
    stored = conn.execute(text("SELECT approved_by FROM work_order WHERE id = :w"), {"w": WA})
    assert str(stored.scalar_one()) == UA


def test_approved_by_of_another_tenant_is_rejected_by_the_composite_fk(conn: Connection) -> None:
    as_tenant(conn, TA)
    with pytest.raises(IntegrityError) as exc, conn.begin_nested():
        conn.execute(
            text("UPDATE work_order SET approved_by = :u WHERE id = :w"), {"u": UB, "w": WA}
        )
    assert constraint(exc.value) == "work_order_approved_by_fk"


def test_app_still_cannot_update_other_work_order_columns(conn: Connection) -> None:
    as_tenant(conn, TA)
    for column in ("type", "tenant_id", "created_by", "installation_id"):
        expect_no_privilege(conn, f"UPDATE work_order SET {column} = {column}")
