"""wo_signature (migración 0009) en la base de datos.

SQL directo como aeris_app (la API) y aeris_owner (migraciones). Datos ficticios. La tabla es de
solo inserción: la BD recalcula los dos SHA-256 y rechaza lo que no cuadre.
"""

import hashlib
import json
import re
import uuid
from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Any

import pytest
from sqlalchemy import Connection, Engine, create_engine, select, text
from sqlalchemy.dialects import postgresql
from sqlalchemy.exc import DataError, IntegrityError, ProgrammingError

from aeris.models import WoSignature
from aeris.signatures.snapshot import SnapshotInput, build_snapshot, canonical_json
from tests.conftest import MigratedDb

TA = "00000000-0000-0000-0000-00000000000a"
TB = "00000000-0000-0000-0000-00000000000b"
CA = "00000000-0000-0000-0000-0000000c00a1"
CB = "00000000-0000-0000-0000-0000000c00b1"
IA = "00000000-0000-0000-0000-0000000100a1"
IB = "00000000-0000-0000-0000-0000000100b1"
UA = "00000000-0000-0000-0000-0000000a00a1"
UA2 = "00000000-0000-0000-0000-0000000a00a2"
UB = "00000000-0000-0000-0000-0000000a00b1"
WA = "00000000-0000-0000-0000-000000a000a1"  # OT de A ya firmada
WB = "00000000-0000-0000-0000-000000a000b1"  # OT de B ya firmada
WA2 = "00000000-0000-0000-0000-000000a000a2"  # OT de A sin firma
WA3 = "00000000-0000-0000-0000-000000a000a3"  # OT de A sin firma

COLUMNS = {
    "id",
    "tenant_id",
    "work_order_id",
    "signer_name",
    "signer_role",
    "signed_at",
    "signed_by_user_id",
    "signature_png",
    "png_sha256",
    "snapshot",
    "snapshot_sha256",
    "snapshot_version",
    "created_at",
    "updated_at",
}
PNG_HEADER = b"\x89PNG\r\n\x1a\n"
MAX_PNG = 204800
MAX_SNAPSHOT = 1048576
DEFAULT_PNG_SHA = hashlib.sha256(PNG_HEADER + b"cuerpo-ficticio").hexdigest()
SIGNED_AT = datetime(2026, 11, 20, 9, 30, 0, tzinfo=UTC)

INSERT = (
    "INSERT INTO wo_signature (tenant_id, work_order_id, signer_name, signer_role, signed_at, "
    "signed_by_user_id, signature_png, png_sha256, snapshot, snapshot_sha256, snapshot_version) "
    "VALUES (:t, :w, :name, :role, :signed_at, :u, :png, :png_sha, :snapshot, :snap_sha, :version)"
)


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def snapshot_of(
    png_sha: str,
    *,
    work_order_id: object = WA2,
    name: object = "Ana Núñez",
    role: object = "Titular de la instalación",
    user_id: object = UA,
    drop: tuple[str, ...] = (),
    **extra: object,
) -> str:
    """JSON canónico (claves ordenadas, compacto, UTF-8 sin escapes) como lo fabricará la API.

    Mismas claves que `build_snapshot` (signatures/snapshot.py) en lo que la BD comprueba:
    work_order.id, signer.name, signer.role, technician.user_id, png_sha256, snapshot_version.
    `drop` quita claves ("signer" o "signer.role") para probar su ausencia.
    """
    obj: dict[str, Any] = {
        "png_sha256": png_sha,
        "snapshot_version": 1,
        "work_order": {"id": str(work_order_id)},
        "signer": {"name": name, "role": role},
        "technician": {"user_id": str(user_id)},
    } | extra
    for path in drop:
        parent, _, leaf = path.rpartition(".")
        target = obj[parent] if parent else obj
        del target[leaf]
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def _sig(**kw: object) -> dict[str, object]:
    """Fila válida; los hashes se recalculan desde png y snapshot salvo que se pasen a mano."""
    png = kw.pop("png", PNG_HEADER + b"cuerpo-ficticio")
    assert isinstance(png, bytes)
    png_sha = kw.pop("png_sha", sha(png))
    snapshot = kw.pop("snapshot", None)
    if snapshot is None:
        # El snapshot por defecto refleja las columnas efectivas (w, name, role, u).
        snapshot = snapshot_of(
            str(png_sha),
            work_order_id=kw.get("w", WA2),
            name=kw.get("name", "Ana Núñez"),
            role=kw.get("role", "Titular de la instalación"),
            user_id=kw.get("u", UA),
        )
    assert isinstance(snapshot, str)
    base: dict[str, object] = {
        "t": TA,
        "w": WA2,
        "name": "Ana Núñez",
        "role": "Titular de la instalación",
        "signed_at": SIGNED_AT,
        "u": UA,
        "png": png,
        "png_sha": png_sha,
        "snapshot": snapshot,
        "snap_sha": sha(snapshot.encode("utf-8")),
        "version": 1,
    }
    return base | kw


@pytest.fixture(scope="module")
def seeded(migrated_db: MigratedDb) -> MigratedDb:
    """Dos empresas con una OT firmada cada una; la empresa A tiene dos OT más sin firma."""
    engine = create_engine(migrated_db.owner_url)
    plan = (
        (TA, CA, IA, (UA, UA2), (WA, WA2, WA3), "A"),
        (TB, CB, IB, (UB,), (WB,), "B"),
    )
    for t, c, inst, users, orders, tag in plan:
        with engine.begin() as conn:
            conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": t})
            conn.execute(
                text("INSERT INTO tenant (id, name, tax_id) VALUES (:t, 'Empresa', :x)"),
                {"t": t, "x": f"TAX-{tag}"},
            )
            for n, u in enumerate(users):
                conn.execute(
                    text(
                        "INSERT INTO app_user (id, tenant_id, name, email, roles, language, "
                        "pressure_unit) VALUES (:id, :t, 'U', :em, ARRAY['technician'], 'es', "
                        "'bar')"
                    ),
                    {"id": u, "t": t, "em": f"u{n}@{tag.lower()}.test"},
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
                    {"id": wo, "t": t, "i": inst, "u": users[0]},
                )
            conn.execute(text(INSERT), _sig(t=t, w=orders[0], u=users[0], name=f"Firmante {tag}"))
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


def count(conn: Connection, table: str = "wo_signature") -> int:
    return int(conn.execute(text(f"SELECT count(*) FROM {table}")).scalar_one())


def expect_violation(conn: Connection, params: dict[str, object]) -> IntegrityError:
    with pytest.raises(IntegrityError) as exc, conn.begin_nested():
        conn.execute(text(INSERT), params)
    return exc.value


def expect_rejected(conn: Connection, params: dict[str, object]) -> IntegrityError | DataError:
    """Rechazo por CHECK (IntegrityError) o por JSON ilegible al convertirlo (DataError)."""
    with pytest.raises((IntegrityError, DataError)) as exc, conn.begin_nested():
        conn.execute(text(INSERT), params)
    return exc.value  # type: ignore[no-any-return]


def expect_no_privilege(conn: Connection, stmt: str) -> None:
    with pytest.raises(ProgrammingError) as exc, conn.begin_nested():
        conn.execute(text(stmt))
    assert "InsufficientPrivilege" in type(exc.value.orig).__name__, stmt


def constraint(err: IntegrityError | DataError) -> str | None:
    assert err.orig is not None
    return err.orig.diag.constraint_name  # type: ignore[attr-defined,no-any-return]


# --- Estructura -----------------------------------------------------------------------------


def test_table_and_columns_exist(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    with engine.connect() as c:
        rows = c.execute(
            text(
                "SELECT column_name, data_type, is_nullable, column_default "
                "FROM information_schema.columns "
                "WHERE table_schema = 'public' AND table_name = 'wo_signature'"
            )
        ).all()
    engine.dispose()
    assert {r[0] for r in rows} == COLUMNS
    by_name = {r[0]: r for r in rows}
    assert by_name["snapshot"][1] == "text"  # no jsonb: jsonb reordena claves y rompe el hash
    assert by_name["signature_png"][1] == "bytea"
    assert by_name["signed_at"][1] == "timestamp with time zone"
    assert by_name["signed_at"][3] is None  # sin default: lo fija el servidor
    for name in COLUMNS:
        assert by_name[name][2] == "NO", name


def test_foreign_keys_are_composite_and_restrict(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    with engine.connect() as c:
        defs = [
            r[0]
            for r in c.execute(
                text(
                    "SELECT pg_get_constraintdef(oid) FROM pg_constraint "
                    "WHERE contype = 'f' AND conrelid = 'public.wo_signature'::regclass"
                )
            )
        ]
    engine.dispose()
    assert any(
        "FOREIGN KEY (tenant_id, work_order_id) REFERENCES work_order(tenant_id, id)" in d
        for d in defs
    )
    assert any(
        "FOREIGN KEY (tenant_id, signed_by_user_id) REFERENCES app_user(tenant_id, id)" in d
        for d in defs
    )
    assert any("REFERENCES tenant(id)" in d for d in defs)
    assert len(defs) == 3
    assert all("ON DELETE RESTRICT" in d for d in defs)


# --- Inserción válida -----------------------------------------------------------------------


def test_valid_signature_is_accepted_and_stored_verbatim(conn: Connection) -> None:
    as_tenant(conn, TA)
    params = _sig()
    conn.execute(text(INSERT), params)
    row = conn.execute(
        text(
            "SELECT signer_name, signed_at, signature_png, snapshot, snapshot_version, "
            "created_at, updated_at FROM wo_signature WHERE work_order_id = :w"
        ),
        {"w": WA2},
    ).one()
    assert row[0] == "Ana Núñez"
    assert row[1] == SIGNED_AT
    assert bytes(row[2]) == params["png"]
    assert row[3] == params["snapshot"]  # text: se conserva byte a byte, con la ñ sin escapar
    assert row[4] == 1
    assert row[5] is not None and row[6] is not None


def test_png_of_exactly_the_limit_is_accepted(conn: Connection) -> None:
    as_tenant(conn, TA)
    conn.execute(text(INSERT), _sig(png=PNG_HEADER + b"\x00" * (MAX_PNG - len(PNG_HEADER))))


def test_minimal_png_is_accepted(conn: Connection) -> None:
    as_tenant(conn, TA)
    conn.execute(text(INSERT), _sig(png=PNG_HEADER))


@pytest.mark.parametrize("value", ["A", "x" * 120, "Ñandú Pérez-Gómez"])
def test_signer_boundaries_are_accepted(conn: Connection, value: str) -> None:
    as_tenant(conn, TA)
    conn.execute(text(INSERT), _sig(name=value, role=value))


# --- UNIQUE ---------------------------------------------------------------------------------


def test_second_signature_for_the_same_work_order_fails(conn: Connection) -> None:
    as_tenant(conn, TA)
    err = expect_violation(conn, _sig(w=WA))
    assert constraint(err) == "wo_signature_tenant_work_order_key"


def test_second_signature_fails_even_with_another_signer(conn: Connection) -> None:
    as_tenant(conn, TA)
    conn.execute(text(INSERT), _sig(w=WA2))
    err = expect_violation(conn, _sig(w=WA2, u=UA2, name="Otra persona"))
    assert constraint(err) == "wo_signature_tenant_work_order_key"


# --- PNG ------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "png",
    [
        b"GIF89a-no-es-png",
        b"\x89PNG\r\n\x1a",  # cabecera truncada (7 bytes)
        b"\x89PNG\r\n\x1a\x0b" + b"x" * 20,  # último byte de la cabecera distinto
        b" " + PNG_HEADER,  # cabecera desplazada
        b"\x00" * 100,
    ],
)
def test_non_png_is_rejected(conn: Connection, png: bytes) -> None:
    as_tenant(conn, TA)
    assert constraint(expect_violation(conn, _sig(png=png))) == "wo_signature_png_header"


def test_empty_png_is_rejected(conn: Connection) -> None:
    as_tenant(conn, TA)
    err = expect_violation(conn, _sig(png=b""))
    assert constraint(err) in {"wo_signature_png_size", "wo_signature_png_header"}
    with pytest.raises(IntegrityError), conn.begin_nested():  # NULL: NOT NULL
        conn.execute(text(INSERT), _sig() | {"png": None})


def test_png_over_the_limit_is_rejected(conn: Connection) -> None:
    as_tenant(conn, TA)
    big = PNG_HEADER + b"\x00" * (MAX_PNG - len(PNG_HEADER) + 1)
    assert len(big) == MAX_PNG + 1
    assert constraint(expect_violation(conn, _sig(png=big))) == "wo_signature_png_size"


# --- Hashes ---------------------------------------------------------------------------------


def test_png_hash_that_does_not_match_the_image_is_rejected(conn: Connection) -> None:
    as_tenant(conn, TA)
    wrong = sha(b"otra imagen")
    # Mismo hash equivocado en columna y en el snapshot: solo falla el cálculo de la BD.
    params = _sig(png_sha=wrong, snapshot=snapshot_of(wrong))
    assert constraint(expect_violation(conn, params)) == "wo_signature_png_sha256_matches"


def test_snapshot_hash_that_does_not_match_the_snapshot_is_rejected(conn: Connection) -> None:
    as_tenant(conn, TA)
    err = expect_violation(conn, _sig(snap_sha=sha(b"otro snapshot")))
    assert constraint(err) == "wo_signature_snapshot_sha256_matches"


def test_snapshot_hash_is_computed_over_utf8_bytes(conn: Connection) -> None:
    """Un hash calculado sobre ASCII escapado (\\u00f1) no vale: la BD hashea el texto en UTF-8."""
    as_tenant(conn, TA)
    escaped = json.dumps(json.loads(_sig()["snapshot"]), sort_keys=True, separators=(",", ":"))  # type: ignore[arg-type]
    assert "\\u00f1" in escaped
    err = expect_violation(conn, _sig(snap_sha=sha(escaped.encode("utf-8"))))
    assert constraint(err) == "wo_signature_snapshot_sha256_matches"


def column_format_name(column: str) -> str:
    return {
        "png_sha": "wo_signature_png_sha256_format",
        "snap_sha": "wo_signature_snapshot_sha256_format",
    }[column]


@pytest.mark.parametrize("column", ["png_sha", "snap_sha"])
def test_uppercase_hash_is_rejected(conn: Connection, column: str) -> None:
    """El hash en mayúsculas representa el mismo valor, pero el formato canónico es minúscula."""
    as_tenant(conn, TA)
    good = _sig()
    upper = str(good[column]).upper()
    assert upper != good[column]
    err = expect_violation(conn, good | {column: upper})
    assert constraint(err) == column_format_name(column)


@pytest.mark.parametrize("column", ["png_sha", "snap_sha"])
@pytest.mark.parametrize("bad", ["", "abc", "g" * 64, "a" * 63, "a" * 65, " " + "a" * 63])
def test_malformed_hash_is_rejected(conn: Connection, column: str, bad: str) -> None:
    as_tenant(conn, TA)
    err = expect_violation(conn, _sig() | {column: bad})
    assert constraint(err) == column_format_name(column)


def test_snapshot_png_hash_must_match_the_column(conn: Connection) -> None:
    as_tenant(conn, TA)
    # El snapshot declara otro hash de PNG; las columnas y sus propios hashes son correctos.
    params = _sig(snapshot=snapshot_of(sha(b"otra imagen")))
    assert constraint(expect_violation(conn, params)) == "wo_signature_snapshot_png_hash"


@pytest.mark.parametrize(
    "snapshot",
    [
        "[]",  # JSON válido pero no es un objeto
        '"texto"',
        "null",
        '{"snapshot_version":1}',  # sin png_sha256: NULL no puede colarse por el CHECK
        '{"png_sha256":null,"snapshot_version":1}',
    ],
)
def test_snapshot_must_be_an_object_with_the_png_hash(conn: Connection, snapshot: str) -> None:
    as_tenant(conn, TA)
    err = expect_rejected(conn, _sig(snapshot=snapshot))
    assert isinstance(err, IntegrityError)
    assert constraint(err) in {"wo_signature_snapshot_is_object", "wo_signature_snapshot_png_hash"}


@pytest.mark.parametrize("snapshot", ["", "no es json", '{"a":', "{'a': 1}"])
def test_invalid_json_snapshot_is_rejected(conn: Connection, snapshot: str) -> None:
    as_tenant(conn, TA)
    err = expect_rejected(conn, _sig(snapshot=snapshot, snap_sha=sha(snapshot.encode("utf-8"))))
    if isinstance(err, IntegrityError):
        assert constraint(err) in {
            "wo_signature_snapshot_is_object",
            "wo_signature_snapshot_png_hash",
        }


def test_snapshot_version_inside_json_must_match_the_column(conn: Connection) -> None:
    as_tenant(conn, TA)
    png_sha = sha(PNG_HEADER + b"cuerpo-ficticio")
    err = expect_violation(conn, _sig(snapshot=snapshot_of(png_sha, snapshot_version=2)))
    assert constraint(err) == "wo_signature_snapshot_version_matches"


# --- Snapshot coherente con las columnas ---------------------------------------------------

SNAPSHOT_KEYS = [
    # (clave que se altera, restricción que debe saltar)
    ("work_order_id", "wo_signature_snapshot_work_order_id_matches"),
    ("name", "wo_signature_snapshot_signer_name_matches"),
    ("role", "wo_signature_snapshot_signer_role_matches"),
    ("user_id", "wo_signature_snapshot_technician_matches"),
]
OTHER_VALUES = {
    "work_order_id": WA3,
    "name": "Otra Persona",
    "role": "Gerente",
    "user_id": UA2,
}


@pytest.mark.parametrize(("key", "name"), SNAPSHOT_KEYS)
def test_snapshot_value_must_match_its_column(conn: Connection, key: str, name: str) -> None:
    """El snapshot declara otro valor que la columna; el resto cuadra y los hashes son válidos."""
    as_tenant(conn, TA)
    snap = snapshot_of(DEFAULT_PNG_SHA, **{key: OTHER_VALUES[key]})  # type: ignore[arg-type]
    assert constraint(expect_violation(conn, _sig(snapshot=snap))) == name


@pytest.mark.parametrize(
    ("drop", "allowed"),
    [
        ("work_order.id", {"wo_signature_snapshot_work_order_id_matches"}),
        ("work_order", {"wo_signature_snapshot_work_order_id_matches"}),
        ("signer.name", {"wo_signature_snapshot_signer_name_matches"}),
        ("signer.role", {"wo_signature_snapshot_signer_role_matches"}),
        (
            "signer",
            {
                "wo_signature_snapshot_signer_name_matches",
                "wo_signature_snapshot_signer_role_matches",
            },
        ),
        ("technician.user_id", {"wo_signature_snapshot_technician_matches"}),
        ("technician", {"wo_signature_snapshot_technician_matches"}),
    ],
)
def test_snapshot_missing_key_is_rejected(conn: Connection, drop: str, allowed: set[str]) -> None:
    """Clave ausente: NULL no puede colarse como "cumple" (coalesce a false)."""
    as_tenant(conn, TA)
    snap = snapshot_of(DEFAULT_PNG_SHA, drop=(drop,))
    assert constraint(expect_violation(conn, _sig(snapshot=snap))) in allowed


def _padded_snapshot(size: int, filler: str = "x") -> str:
    """Snapshot válido de exactamente `size` bytes UTF-8 (relleno en la clave `pad`)."""
    base = len(snapshot_of(DEFAULT_PNG_SHA, pad="").encode("utf-8"))
    n = size - base
    if len(filler.encode("utf-8")) == 2:
        assert n % 2 == 0
        n //= 2
    snap = snapshot_of(DEFAULT_PNG_SHA, pad=filler * n)
    assert len(snap.encode("utf-8")) == size
    return snap


def test_snapshot_of_exactly_the_limit_is_accepted(conn: Connection) -> None:
    as_tenant(conn, TA)
    conn.execute(text(INSERT), _sig(snapshot=_padded_snapshot(MAX_SNAPSHOT)))


def test_snapshot_one_byte_over_the_limit_is_rejected(conn: Connection) -> None:
    as_tenant(conn, TA)
    snap = _padded_snapshot(MAX_SNAPSHOT + 1)
    assert constraint(expect_violation(conn, _sig(snapshot=snap))) == "wo_signature_snapshot_size"


def test_snapshot_limit_counts_bytes_not_characters(conn: Connection) -> None:
    """Menos caracteres que el límite pero más bytes UTF-8: se rechaza (octet_length)."""
    as_tenant(conn, TA)
    snap = _padded_snapshot(MAX_SNAPSHOT + 2, filler="ñ")
    assert len(snap) < MAX_SNAPSHOT
    assert constraint(expect_violation(conn, _sig(snapshot=snap))) == "wo_signature_snapshot_size"


# --- Versión, firmante, fecha ---------------------------------------------------------------


@pytest.mark.parametrize("version", [0, 2, -1])
def test_snapshot_version_must_be_1(conn: Connection, version: int) -> None:
    as_tenant(conn, TA)
    assert constraint(expect_violation(conn, _sig(version=version))) == (
        "wo_signature_snapshot_version_is_1"
    )


@pytest.mark.parametrize(
    "value",
    ["", " ", "   ", " Ana", "Ana ", "\tAna", "Ana\n", "x" * 121, " " + "x" * 120],
)
@pytest.mark.parametrize(("key", "name"), [("name", "signer_name"), ("role", "signer_role")])
def test_signer_fields_must_be_trimmed_and_1_to_120(
    conn: Connection, key: str, name: str, value: str
) -> None:
    as_tenant(conn, TA)
    err = expect_violation(conn, _sig(**{key: value}))
    assert constraint(err) == f"wo_signature_{name}_valid"


def test_signed_at_is_required_and_has_no_default(conn: Connection) -> None:
    as_tenant(conn, TA)
    with pytest.raises(IntegrityError) as exc, conn.begin_nested():
        conn.execute(text(INSERT), _sig(signed_at=None))
    assert "null value" in str(exc.value.orig)
    with pytest.raises(IntegrityError) as exc2, conn.begin_nested():
        conn.execute(
            text(
                "INSERT INTO wo_signature (tenant_id, work_order_id, signer_name, signer_role, "
                "signed_by_user_id, signature_png, png_sha256, snapshot, snapshot_sha256, "
                "snapshot_version) VALUES (:t, :w, :name, :role, :u, :png, :png_sha, :snapshot, "
                ":snap_sha, :version)"
            ),
            {k: v for k, v in _sig().items() if k != "signed_at"},
        )
    assert "null value" in str(exc2.value.orig)


@pytest.mark.parametrize("column", ["signed_by_user_id", "signer_name", "snapshot"])
def test_required_columns_are_not_null(conn: Connection, column: str) -> None:
    as_tenant(conn, TA)
    key = {"signed_by_user_id": "u", "signer_name": "name", "snapshot": "snapshot"}[column]
    with pytest.raises((IntegrityError, DataError)), conn.begin_nested():
        conn.execute(text(INSERT), _sig() | {key: None})


# --- FKs compuestas -------------------------------------------------------------------------


def test_foreign_work_order_is_rejected(conn: Connection) -> None:
    as_tenant(conn, TA)
    err = expect_violation(conn, _sig(w=WB))
    assert constraint(err) == "wo_signature_work_order_fk"


def test_unknown_work_order_is_rejected(conn: Connection) -> None:
    as_tenant(conn, TA)
    err = expect_violation(conn, _sig(w="00000000-0000-0000-0000-000000ffffff"))
    assert constraint(err) == "wo_signature_work_order_fk"


def test_signer_user_of_another_tenant_is_rejected(conn: Connection) -> None:
    as_tenant(conn, TA)
    err = expect_violation(conn, _sig(u=UB))
    assert constraint(err) == "wo_signature_signed_by_fk"


def test_unknown_signer_user_is_rejected(conn: Connection) -> None:
    as_tenant(conn, TA)
    err = expect_violation(conn, _sig(u="00000000-0000-0000-0000-000000ffffff"))
    assert constraint(err) == "wo_signature_signed_by_fk"


SIGNER_ONLY_USER = "00000000-0000-0000-0000-0000000a00a9"


def test_signed_work_order_cannot_be_deleted(seeded: MigratedDb) -> None:
    """ON DELETE RESTRICT: ni como propietario se borra la OT firmada (sin otras dependencias)."""
    engine = create_engine(seeded.owner_url)
    with engine.connect() as c:
        c.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TA})
        with pytest.raises(IntegrityError) as exc:
            c.execute(text("DELETE FROM work_order WHERE id = :id"), {"id": WA})
        c.rollback()
    engine.dispose()
    assert constraint(exc.value) == "wo_signature_work_order_fk"


def test_user_who_only_signed_cannot_be_deleted(seeded: MigratedDb) -> None:
    """Usuario que solo firmó (ni created_by ni técnico de nada): lo frena la FK de la firma."""
    engine = create_engine(seeded.owner_url)
    setup = (
        "INSERT INTO app_user (id, tenant_id, name, email, roles, language, pressure_unit) "
        "VALUES (:id, :t, 'Solo firma', 'solo@a.test', ARRAY['technician'], 'es', 'bar')"
    )
    with engine.connect() as c:
        c.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TA})
        c.execute(text(setup), {"id": SIGNER_ONLY_USER, "t": TA})
        params = _sig(u=SIGNER_ONLY_USER, w=WA3, name="Solo firma")
        c.execute(text(INSERT), params)
        with pytest.raises(IntegrityError) as exc:
            c.execute(text("DELETE FROM app_user WHERE id = :id"), {"id": SIGNER_ONLY_USER})
        c.rollback()
    engine.dispose()
    assert constraint(exc.value) == "wo_signature_signed_by_fk"


# --- RLS ------------------------------------------------------------------------------------


def test_connected_as_aeris_app(conn: Connection) -> None:
    assert conn.execute(text("SELECT current_user")).scalar_one() == "aeris_app"


def test_without_tenant_context_nothing_is_visible(conn: Connection) -> None:
    assert count(conn) == 0


def test_each_tenant_sees_only_its_signatures(conn: Connection) -> None:
    for tenant, wo in ((TA, WA), (TB, WB)):
        as_tenant(conn, tenant)
        rows = conn.execute(text("SELECT tenant_id::text, work_order_id::text FROM wo_signature"))
        assert set(rows.all()) == {(tenant, wo)}


def test_other_tenant_signature_is_invisible_by_id(conn: Connection) -> None:
    as_tenant(conn, TA)
    n = conn.execute(
        text("SELECT count(*) FROM wo_signature WHERE work_order_id = :w"), {"w": WB}
    ).scalar_one()
    assert n == 0


def test_app_cannot_insert_for_another_tenant(conn: Connection) -> None:
    as_tenant(conn, TA)
    with pytest.raises(ProgrammingError) as exc, conn.begin_nested():
        conn.execute(text(INSERT), _sig(t=TB, w=WB, u=UB))
    assert "row-level security" in str(exc.value.orig)


def test_insert_without_tenant_context_fails(conn: Connection) -> None:
    with pytest.raises(ProgrammingError) as exc, conn.begin_nested():
        conn.execute(text(INSERT), _sig())
    assert "row-level security" in str(exc.value.orig)


def test_rls_enabled_forced_and_policy_scoped(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    with engine.connect() as c:
        rls, force = c.execute(
            text(
                "SELECT relrowsecurity, relforcerowsecurity FROM pg_class "
                "WHERE oid = 'public.wo_signature'::regclass"
            )
        ).one()
        pol = c.execute(
            text(
                "SELECT policyname, roles::text, cmd FROM pg_policies "
                "WHERE tablename = 'wo_signature'"
            )
        ).all()
    engine.dispose()
    assert rls and force
    assert [p[0] for p in pol] == ["tenant_isolation"]
    assert "aeris_app" in pol[0][1] and "aeris_owner" in pol[0][1]
    assert "public" not in pol[0][1].lower().replace("aeris", "")


# --- Permisos: solo inserción ---------------------------------------------------------------


@pytest.mark.parametrize(
    "stmt",
    [
        "UPDATE wo_signature SET signer_name = 'Otro'",
        "UPDATE wo_signature SET signer_role = 'Otro'",
        "UPDATE wo_signature SET signed_at = now()",
        "UPDATE wo_signature SET signature_png = '\\x89504e470d0a1a0a'",
        "UPDATE wo_signature SET png_sha256 = png_sha256",
        "UPDATE wo_signature SET snapshot = snapshot",
        "UPDATE wo_signature SET snapshot_sha256 = snapshot_sha256",
        "UPDATE wo_signature SET snapshot_version = 1",
        "UPDATE wo_signature SET signed_by_user_id = signed_by_user_id",
        "UPDATE wo_signature SET work_order_id = work_order_id",
        f"UPDATE wo_signature SET tenant_id = '{TB}'",
        "UPDATE wo_signature SET id = gen_random_uuid()",
        "UPDATE wo_signature SET created_at = now()",
        "UPDATE wo_signature SET updated_at = now()",
    ],
)
def test_app_cannot_update_any_column(conn: Connection, stmt: str) -> None:
    as_tenant(conn, TA)
    expect_no_privilege(conn, stmt)


def test_app_cannot_delete_or_truncate(conn: Connection) -> None:
    as_tenant(conn, TA)
    expect_no_privilege(conn, "DELETE FROM wo_signature")
    expect_no_privilege(conn, "DELETE FROM wo_signature WHERE work_order_id = '" + WA + "'")
    expect_no_privilege(conn, "TRUNCATE wo_signature")
    expect_no_privilege(conn, "TRUNCATE wo_signature CASCADE")


def test_app_cannot_alter_or_disable_protections(conn: Connection) -> None:
    as_tenant(conn, TA)
    expect_no_privilege(conn, "ALTER TABLE wo_signature DISABLE ROW LEVEL SECURITY")
    expect_no_privilege(conn, "DROP POLICY tenant_isolation ON wo_signature")


def test_signature_survives_attempted_tampering(conn: Connection) -> None:
    as_tenant(conn, TA)
    before = conn.execute(
        text("SELECT signer_name, png_sha256, snapshot_sha256 FROM wo_signature")
    ).one()
    expect_no_privilege(conn, "UPDATE wo_signature SET signer_name = 'Manipulada'")
    expect_no_privilege(conn, "DELETE FROM wo_signature")
    after = conn.execute(
        text("SELECT signer_name, png_sha256, snapshot_sha256 FROM wo_signature")
    ).one()
    assert before == after


def test_exact_privileges_per_role(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    privs = ("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER")
    table = "public.wo_signature"
    with engine.connect() as c:
        granted = {
            p
            for p in privs
            if c.execute(
                text("SELECT has_table_privilege('aeris_app', :t, :p)"), {"t": table, "p": p}
            ).scalar_one()
        }
        assert granted == {"SELECT", "INSERT"}
        # Ni siquiera UPDATE por columna ni REFERENCES por columna.
        for p in ("UPDATE", "REFERENCES"):
            assert not c.execute(
                text("SELECT has_any_column_privilege('aeris_app', :t, :p)"),
                {"t": table, "p": p},
            ).scalar_one(), p
        for role in ("aeris_auth", "public"):
            for p in privs:
                assert not c.execute(
                    text("SELECT has_table_privilege(:r, :t, :p)"), {"r": role, "t": table, "p": p}
                ).scalar_one(), (role, p)
            for p in ("SELECT", "INSERT", "UPDATE", "REFERENCES"):
                assert not c.execute(
                    text("SELECT has_any_column_privilege(:r, :t, :p)"),
                    {"r": role, "t": table, "p": p},
                ).scalar_one(), (role, p)
        acl = c.execute(
            text("SELECT relacl::text FROM pg_class WHERE oid = 'public.wo_signature'::regclass")
        ).scalar_one()
        grantees = {
            r[0]
            for r in c.execute(
                text(
                    "SELECT DISTINCT grantee FROM information_schema.role_table_grants "
                    "WHERE table_name = 'wo_signature'"
                )
            )
        }
        col_priv = {
            (g, p)
            for g, p in c.execute(
                text(
                    "SELECT grantee, privilege_type FROM information_schema.column_privileges "
                    "WHERE table_name = 'wo_signature' AND grantee <> 'aeris_owner'"
                )
            )
        }
    engine.dispose()
    assert grantees <= {"aeris_owner", "aeris_app"}
    assert col_priv == {("aeris_app", "SELECT"), ("aeris_app", "INSERT")}
    assert acl.count("aeris_app=") == 1
    assert "aeris_app=ar/aeris_owner" in acl  # a (INSERT) y r (SELECT), nada más


def test_updated_at_has_no_trigger_because_there_is_no_update(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    with engine.connect() as c:
        n = c.execute(
            text(
                "SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal "
                "AND tgrelid = 'public.wo_signature'::regclass"
            )
        ).scalar_one()
    engine.dispose()
    assert n == 0


def test_owner_is_aeris_owner(seeded: MigratedDb) -> None:
    engine = create_engine(seeded.admin_url)
    with engine.connect() as c:
        owner = c.execute(
            text(
                "SELECT pg_get_userbyid(relowner) FROM pg_class "
                "WHERE oid = 'public.wo_signature'::regclass"
            )
        ).scalar_one()
    engine.dispose()
    assert owner == "aeris_owner"


# --- Modelo ---------------------------------------------------------------------------------


def test_select_of_the_model_does_not_load_the_heavy_columns() -> None:
    """signature_png (hasta 200 KB) y snapshot (hasta 1 MB) son deferred: no entran en el SELECT."""
    sql = str(select(WoSignature).compile(dialect=postgresql.dialect()))
    assert "wo_signature.signature_png" not in sql
    assert not re.search(r"wo_signature\.snapshot\b", sql)
    # El resto sí: los hashes y la versión siguen cargándose.
    for col in ("png_sha256", "snapshot_sha256", "snapshot_version", "signer_name"):
        assert f"wo_signature.{col}" in sql


# --- UUID en mayúsculas y OT sin plantilla (parte A de S7 paso 2a) --------------------------


def test_snapshot_with_uppercase_work_order_id_is_rejected(conn: Connection) -> None:
    """build_snapshot escribe str(UUID) en minúsculas; la BD no acepta otra grafía."""
    as_tenant(conn, TA)
    snap = snapshot_of(DEFAULT_PNG_SHA, work_order_id=WA2.upper())
    assert WA2.upper() != WA2
    err = expect_violation(conn, _sig(snapshot=snap))
    assert constraint(err) == "wo_signature_snapshot_work_order_id_matches"


def test_snapshot_with_uppercase_technician_id_is_rejected(conn: Connection) -> None:
    as_tenant(conn, TA)
    snap = snapshot_of(DEFAULT_PNG_SHA, user_id=UA.upper())
    assert UA.upper() != UA
    err = expect_violation(conn, _sig(snapshot=snap))
    assert constraint(err) == "wo_signature_snapshot_technician_matches"


def test_snapshot_without_template_is_accepted(conn: Connection) -> None:
    """Snapshot real de build_snapshot para una OT sin plantilla: "template": null."""
    as_tenant(conn, TA)
    snap_obj = build_snapshot(
        SnapshotInput(
            work_order_id=uuid.UUID(WA2),
            work_order_type="corrective",
            equipment_ids=(),
            template_code=None,
            template_version=None,
            answers=(),
            measurements={},
            signer_name="Ana Núñez",
            signer_role="Titular de la instalación",
            technician_id=uuid.UUID(UA),
            signed_at=SIGNED_AT,
            png_sha256=DEFAULT_PNG_SHA,
        )
    )
    assert snap_obj["template"] is None
    text_snapshot = canonical_json(snap_obj).decode("utf-8")
    conn.execute(text(INSERT), _sig(snapshot=text_snapshot))
    stored = conn.execute(
        text("SELECT snapshot FROM wo_signature WHERE work_order_id = :w"), {"w": WA2}
    ).scalar_one()
    assert stored == text_snapshot
    assert '"template":null' in stored
