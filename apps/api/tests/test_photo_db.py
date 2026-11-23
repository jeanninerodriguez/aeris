"""wo_photo (migración 0010) en la base de datos.

SQL directo como aeris_app (la API) y aeris_owner (migraciones). Datos ficticios. La tabla admite
SELECT, INSERT y DELETE (borrar una foto antes de firmar) y nunca UPDATE.
"""

import hashlib
import uuid
from collections.abc import Iterator
from datetime import UTC, datetime

import pytest
from sqlalchemy import Connection, Engine, create_engine, text
from sqlalchemy.exc import IntegrityError, ProgrammingError

from aeris.models import WoPhoto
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
    "storage_key",
    "sha256",
    "size_bytes",
    "width",
    "height",
    "content_type",
    "captured_at",
    "captured_at_source",
    "uploaded_by",
    "created_at",
    "updated_at",
}
MAX_BYTES = 524288
CAPTURED = datetime(2026, 11, 24, 9, 30, 0, tzinfo=UTC)

INSERT = (
    "INSERT INTO wo_photo (id, tenant_id, work_order_id, storage_key, sha256, size_bytes, width, "
    "height, content_type, captured_at, captured_at_source, uploaded_by) VALUES (:id, :t, :w, "
    ":key, :sha, :size, :width, :height, :ctype, :captured, :source, :u)"
)


def photo(**kw: object) -> dict[str, object]:
    """Fila válida (de la empresa A, OT WA); la clave y el hash salen del id salvo que se pasen."""
    new_id = str(kw.pop("id", uuid.uuid4()))
    tenant = str(kw.get("t", TA))
    work_order = str(kw.get("w", WA))
    base: dict[str, object] = {
        "id": new_id,
        "t": tenant,
        "w": work_order,
        "key": f"{tenant}/work-orders/{work_order}/photos/{new_id}.jpg",
        "sha": hashlib.sha256(new_id.encode()).hexdigest(),
        "size": 300_000,
        "width": 1600,
        "height": 1200,
        "ctype": "image/jpeg",
        "captured": CAPTURED,
        "source": "device",
        "u": UA if tenant == TA else UB,
    }
    return base | kw


@pytest.fixture(scope="module")
def seeded(migrated_db: MigratedDb) -> MigratedDb:
    """Dos empresas con una OT cada una (la A con dos), sin fotos."""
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
                    "pressure_unit) VALUES (:id, :t, 'U', :em, ARRAY['technician'], 'es', 'bar')"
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
                        "'preventive', 'in_progress', false, true, :u)"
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
    return int(conn.execute(text("SELECT count(*) FROM wo_photo")).scalar_one())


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


# --- Estructura -----------------------------------------------------------------------------


def test_table_and_columns_exist(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    with engine.connect() as c:
        rows = c.execute(
            text(
                "SELECT column_name, data_type, is_nullable FROM information_schema.columns "
                "WHERE table_schema = 'public' AND table_name = 'wo_photo'"
            )
        ).all()
    engine.dispose()
    assert {r[0] for r in rows} == COLUMNS
    by_name = {r[0]: r for r in rows}
    assert by_name["captured_at"][1] == "timestamp with time zone"
    for name in COLUMNS:
        assert by_name[name][2] == "NO", name


def test_model_maps_the_same_columns() -> None:
    assert {c.name for c in WoPhoto.__table__.columns} == COLUMNS


def test_foreign_keys_are_composite_and_restrict(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    with engine.connect() as c:
        defs = [
            r[0]
            for r in c.execute(
                text(
                    "SELECT pg_get_constraintdef(oid) FROM pg_constraint "
                    "WHERE contype = 'f' AND conrelid = 'public.wo_photo'::regclass"
                )
            )
        ]
    engine.dispose()
    assert any(
        "FOREIGN KEY (tenant_id, work_order_id) REFERENCES work_order(tenant_id, id)" in d
        for d in defs
    )
    assert any(
        "FOREIGN KEY (tenant_id, uploaded_by) REFERENCES app_user(tenant_id, id)" in d for d in defs
    )
    assert any("REFERENCES tenant(id)" in d for d in defs)
    assert len(defs) == 3
    assert all("ON DELETE RESTRICT" in d for d in defs)


# --- Inserción, lectura y borrado como aeris_app --------------------------------------------


def test_valid_photo_is_accepted(conn: Connection) -> None:
    as_tenant(conn, TA)
    params = photo()
    conn.execute(text(INSERT), params)
    row = conn.execute(
        text(
            "SELECT storage_key, sha256, size_bytes, width, height, content_type, captured_at, "
            "captured_at_source, created_at, updated_at FROM wo_photo WHERE id = :i"
        ),
        {"i": params["id"]},
    ).one()
    assert row[0] == params["key"] and row[1] == params["sha"]
    assert (row[2], row[3], row[4], row[5]) == (300_000, 1600, 1200, "image/jpeg")
    assert row[6] == CAPTURED and row[7] == "device"
    assert row[8] is not None and row[9] is not None


@pytest.mark.parametrize("source", ["device", "upload"])
def test_both_capture_sources_are_accepted(conn: Connection, source: str) -> None:
    as_tenant(conn, TA)
    conn.execute(text(INSERT), photo(source=source))


@pytest.mark.parametrize(
    ("size", "width", "height"),
    [(1, 1, 1), (MAX_BYTES, 4000, 4000)],
)
def test_limits_are_accepted(conn: Connection, size: int, width: int, height: int) -> None:
    as_tenant(conn, TA)
    conn.execute(text(INSERT), photo(size=size, width=width, height=height))


def test_app_can_delete_its_own_photo(conn: Connection) -> None:
    as_tenant(conn, TA)
    params = photo()
    conn.execute(text(INSERT), params)
    deleted = conn.execute(text("DELETE FROM wo_photo WHERE id = :i"), {"i": params["id"]})
    assert deleted.rowcount == 1
    assert count(conn) == 0


# --- Rechazos por CHECK ---------------------------------------------------------------------


@pytest.mark.parametrize(
    ("override", "name"),
    [
        ({"sha": "A" * 64}, "wo_photo_sha256_format"),
        ({"sha": "a" * 63}, "wo_photo_sha256_format"),
        ({"size": 0}, "wo_photo_size_range"),
        ({"size": MAX_BYTES + 1}, "wo_photo_size_range"),
        ({"width": 0}, "wo_photo_dimensions_range"),
        ({"height": 4001}, "wo_photo_dimensions_range"),
        ({"ctype": "image/png"}, "wo_photo_content_type_jpeg"),
        ({"source": "exif"}, "wo_photo_captured_at_source_valid"),
    ],
)
def test_check_constraints_reject_bad_values(
    conn: Connection, override: dict[str, object], name: str
) -> None:
    as_tenant(conn, TA)
    assert constraint(expect_violation(conn, photo(**override))) == name


@pytest.mark.parametrize(
    "key",
    [
        f"{TB}/work-orders/{WA}/photos/x.jpg",  # prefijo de otra empresa
        "work-orders/photos/x.jpg",  # sin prefijo de empresa
        f"{TA}/" + "x" * 400,  # demasiado larga
    ],
)
def test_storage_key_must_start_with_the_tenant_and_be_short(conn: Connection, key: str) -> None:
    as_tenant(conn, TA)
    assert constraint(expect_violation(conn, photo(key=key))) == "wo_photo_storage_key_valid"


def test_captured_at_is_required(conn: Connection) -> None:
    as_tenant(conn, TA)
    err = expect_violation(conn, photo(captured=None))
    assert err.orig is not None and err.orig.diag.column_name == "captured_at"  # type: ignore[attr-defined]


# --- UNIQUE ---------------------------------------------------------------------------------


def test_same_hash_twice_in_one_work_order_is_rejected(conn: Connection) -> None:
    as_tenant(conn, TA)
    conn.execute(text(INSERT), photo(sha="b" * 64))
    err = expect_violation(conn, photo(sha="b" * 64))
    assert constraint(err) == "wo_photo_tenant_work_order_sha256_key"


def test_same_hash_in_another_work_order_is_accepted(conn: Connection) -> None:
    as_tenant(conn, TA)
    conn.execute(text(INSERT), photo(sha="c" * 64, w=WA))
    conn.execute(text(INSERT), photo(sha="c" * 64, w=WA2))


def test_storage_key_is_unique(conn: Connection) -> None:
    as_tenant(conn, TA)
    first = photo()
    conn.execute(text(INSERT), first)
    err = expect_violation(conn, photo(key=first["key"], sha="d" * 64))
    assert constraint(err) == "wo_photo_storage_key_key"


# --- Aislamiento entre empresas (RLS) y claves foráneas -------------------------------------


def test_each_tenant_sees_only_its_photos(conn: Connection) -> None:
    as_tenant(conn, TA)
    conn.execute(text(INSERT), photo())
    as_tenant(conn, TB)
    conn.execute(text(INSERT), photo(t=TB, w=WB))
    assert count(conn) == 1
    as_tenant(conn, TA)
    assert count(conn) == 1


def test_tenant_cannot_insert_a_row_of_another_tenant(conn: Connection) -> None:
    as_tenant(conn, TB)
    with pytest.raises(ProgrammingError) as exc, conn.begin_nested():
        conn.execute(text(INSERT), photo())  # tenant_id = A con sesión de B
    assert "row-level security" in str(exc.value.orig)


def test_tenant_cannot_delete_a_row_of_another_tenant(conn: Connection) -> None:
    as_tenant(conn, TA)
    params = photo()
    conn.execute(text(INSERT), params)
    as_tenant(conn, TB)
    deleted = conn.execute(text("DELETE FROM wo_photo WHERE id = :i"), {"i": params["id"]})
    assert deleted.rowcount == 0
    as_tenant(conn, TA)
    assert count(conn) == 1


def test_no_tenant_context_sees_nothing(conn: Connection) -> None:
    as_tenant(conn, TA)
    conn.execute(text(INSERT), photo())
    as_tenant(conn, "")
    assert count(conn) == 0


def test_work_order_of_another_tenant_is_rejected_by_the_composite_fk(conn: Connection) -> None:
    as_tenant(conn, TA)
    err = expect_violation(conn, photo(w=WB))  # tenant A con la OT de B
    assert constraint(err) == "wo_photo_work_order_fk"


def test_uploader_of_another_tenant_is_rejected_by_the_composite_fk(conn: Connection) -> None:
    as_tenant(conn, TA)
    err = expect_violation(conn, photo(u=UB))
    assert constraint(err) == "wo_photo_uploaded_by_fk"


def test_work_order_with_photos_cannot_be_deleted(seeded: MigratedDb) -> None:
    owner = create_engine(seeded.owner_url)
    params = photo(w=WA2, sha="e" * 64)
    with owner.begin() as c:
        c.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TA})
        c.execute(text(INSERT), params)
    with owner.connect() as c, pytest.raises(IntegrityError) as exc:
        c.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TA})
        c.execute(text("DELETE FROM work_order WHERE id = :w"), {"w": WA2})
    assert constraint(exc.value) == "wo_photo_work_order_fk"
    with owner.begin() as c:
        c.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TA})
        c.execute(text("DELETE FROM wo_photo WHERE id = :i"), {"i": params["id"]})
    owner.dispose()


# --- Permisos -------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "stmt",
    [
        "UPDATE wo_photo SET sha256 = sha256",
        "UPDATE wo_photo SET captured_at = captured_at",
        "TRUNCATE wo_photo",
    ],
)
def test_app_cannot_update_or_truncate(conn: Connection, stmt: str) -> None:
    as_tenant(conn, TA)
    expect_no_privilege(conn, stmt)


def test_public_and_auth_have_no_access(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    with engine.connect() as c:
        for role in ("aeris_auth", "public"):
            for priv in ("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"):
                allowed = c.execute(
                    text("SELECT has_table_privilege(:r, 'public.wo_photo', :p)"),
                    {"r": role, "p": priv},
                ).scalar_one()
                assert not allowed, (role, priv)
        for priv in ("SELECT", "INSERT", "DELETE"):
            assert c.execute(
                text("SELECT has_table_privilege('aeris_app', 'public.wo_photo', :p)"),
                {"p": priv},
            ).scalar_one(), priv
        for priv in ("UPDATE", "TRUNCATE", "REFERENCES", "TRIGGER"):
            assert not c.execute(
                text("SELECT has_table_privilege('aeris_app', 'public.wo_photo', :p)"),
                {"p": priv},
            ).scalar_one(), priv
        flags = c.execute(
            text(
                "SELECT relrowsecurity, relforcerowsecurity FROM pg_class "
                "WHERE oid = 'public.wo_photo'::regclass"
            )
        ).one()
        assert tuple(flags) == (True, True)
    engine.dispose()
