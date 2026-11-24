import pytest
from alembic import command
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.exc import DBAPIError, IntegrityError, ProgrammingError

from aeris.models import Base
from tests.conftest import Cluster, MigratedDb, alembic_config, new_database

EXPECTED_TABLES = {
    "tenant",
    "app_user",
    "credential",
    "audit_log",
    "sync_operation",
    "rls_probe",
    "auth_session",
    "customer",
    "installation",
    "equipment",
    "work_order",
    "wo_equipment",
    "wo_checklist",
    "wo_checklist_answer",
    "wo_signature",
    "wo_photo",
    "wo_report",
}
TENANT_TABLES = EXPECTED_TABLES - {"tenant"}


def _tables(db: MigratedDb) -> set[str]:
    engine = create_engine(db.admin_url)
    try:
        return set(inspect(engine).get_table_names()) - {"alembic_version"}
    finally:
        engine.dispose()


def test_upgrade_downgrade_upgrade(empty_db: MigratedDb) -> None:
    config = alembic_config(empty_db.owner_url)
    command.upgrade(config, "head")
    assert _tables(empty_db) == EXPECTED_TABLES
    command.downgrade(config, "base")
    assert _tables(empty_db) == set()
    command.upgrade(config, "head")
    assert _tables(empty_db) == EXPECTED_TABLES


SCHEMA_QUERIES = {
    "tables": "SELECT c.relname, c.relkind, pg_get_userbyid(c.relowner), c.relrowsecurity, "
    "c.relforcerowsecurity, c.relacl::text FROM pg_class c JOIN pg_namespace n "
    "ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind IN ('r', 'S', 'i', 'v')",
    "columns": "SELECT table_name, column_name, ordinal_position, data_type, numeric_precision, "
    "numeric_scale, is_nullable, column_default FROM information_schema.columns "
    "WHERE table_schema = 'public'",
    "constraints": "SELECT conrelid::regclass::text, conname, pg_get_constraintdef(oid) "
    "FROM pg_constraint WHERE connamespace = 'public'::regnamespace",
    "indexes": "SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = 'public'",
    "policies": "SELECT tablename, policyname, roles::text, cmd, qual, with_check "
    "FROM pg_policies WHERE schemaname = 'public'",
    "triggers": "SELECT tgrelid::regclass::text, tgname, pg_get_triggerdef(oid) "
    "FROM pg_trigger WHERE NOT tgisinternal",
    "table_grants": "SELECT table_name, grantee, privilege_type FROM "
    "information_schema.role_table_grants WHERE table_schema = 'public'",
    "column_grants": "SELECT table_name, column_name, grantee, privilege_type FROM "
    "information_schema.column_privileges WHERE table_schema = 'public'",
    "functions": "SELECT p.proname, pg_get_userbyid(p.proowner), p.proacl::text, "
    "pg_get_functiondef(p.oid) FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace",
}


def _schema_snapshot(db: MigratedDb) -> dict[str, list[tuple[object, ...]]]:
    engine = create_engine(db.admin_url)
    try:
        with engine.connect() as conn:
            return {
                name: sorted((tuple(map(str, row)) for row in conn.execute(text(sql))), key=repr)
                for name, sql in SCHEMA_QUERIES.items()
            }
    finally:
        engine.dispose()


def test_downgrade_0008_restores_the_0007_schema(empty_db: MigratedDb) -> None:
    config = alembic_config(empty_db.owner_url)
    command.upgrade(config, "0007")
    before = _schema_snapshot(empty_db)
    command.upgrade(config, "0008")
    after_upgrade = _schema_snapshot(empty_db)
    assert after_upgrade != before  # la comparación detecta cambios de verdad
    assert {"wo_checklist", "wo_checklist_answer"} <= {r[0] for r in after_upgrade["tables"]}
    command.downgrade(config, "0007")
    after_downgrade = _schema_snapshot(empty_db)
    for name, rows in before.items():
        assert after_downgrade[name] == rows, name


def test_downgrade_0009_restores_the_0008_schema(empty_db: MigratedDb) -> None:
    config = alembic_config(empty_db.owner_url)
    command.upgrade(config, "0008")
    before = _schema_snapshot(empty_db)
    command.upgrade(config, "0009")
    after_upgrade = _schema_snapshot(empty_db)
    assert after_upgrade != before  # la comparación detecta cambios de verdad
    assert "wo_signature" in {r[0] for r in after_upgrade["tables"]}
    command.downgrade(config, "0008")
    after_downgrade = _schema_snapshot(empty_db)
    for name, rows in before.items():
        assert after_downgrade[name] == rows, name


def test_downgrade_0010_restores_the_0009_schema(empty_db: MigratedDb) -> None:
    config = alembic_config(empty_db.owner_url)
    command.upgrade(config, "0009")
    before = _schema_snapshot(empty_db)
    command.upgrade(config, "0010")
    after_upgrade = _schema_snapshot(empty_db)
    assert after_upgrade != before  # la comparación detecta cambios de verdad
    assert "wo_photo" in {r[0] for r in after_upgrade["tables"]}
    command.downgrade(config, "0009")
    after_downgrade = _schema_snapshot(empty_db)
    for name, rows in before.items():
        assert after_downgrade[name] == rows, name


def test_downgrade_0011_restores_the_0010_schema(empty_db: MigratedDb) -> None:
    config = alembic_config(empty_db.owner_url)
    command.upgrade(config, "0010")
    before = _schema_snapshot(empty_db)
    command.upgrade(config, "0011")
    after_upgrade = _schema_snapshot(empty_db)
    assert after_upgrade != before  # la comparación detecta cambios de verdad
    assert "wo_report" in {r[0] for r in after_upgrade["tables"]}
    assert ("work_order", "approved_by") in {r[:2] for r in after_upgrade["column_grants"]}
    command.downgrade(config, "0010")
    after_downgrade = _schema_snapshot(empty_db)
    for name, rows in before.items():
        assert after_downgrade[name] == rows, name


def test_auth_tables_and_lockout_columns(migrated_db: MigratedDb) -> None:
    engine = create_engine(migrated_db.admin_url)
    with engine.connect() as conn:
        names = conn.execute(
            text(
                "SELECT table_name, column_name FROM information_schema.columns "
                "WHERE table_schema = 'public'"
            )
        ).all()
    engine.dispose()
    assert {t for t, _ in names if t.startswith("auth_")} == {"auth_session"}  # auth_token: no aún
    assert {"failed_login_count", "locked_until"} <= {c for t, c in names if t == "app_user"}


def test_models_match_migrated_columns(migrated_db: MigratedDb) -> None:
    engine = create_engine(migrated_db.admin_url)
    insp = inspect(engine)
    for name, table in Base.metadata.tables.items():
        db_cols = {c["name"] for c in insp.get_columns(name)}
        assert {c.name for c in table.columns} == db_cols, name
    engine.dispose()


def test_user_table_is_app_user_not_user(migrated_db: MigratedDb) -> None:
    assert "app_user" in _tables(migrated_db)
    assert "user" not in _tables(migrated_db)


def test_migration_refuses_to_run_as_superuser(cluster: Cluster) -> None:
    db = new_database(cluster, migrate=False)
    with pytest.raises(DBAPIError, match="como aeris_owner"):
        command.upgrade(alembic_config(db.admin_url), "head")


def test_roles_have_no_dangerous_attributes(migrated_db: MigratedDb) -> None:
    engine = create_engine(migrated_db.admin_url)
    with engine.connect() as conn:
        rows = conn.execute(
            text(
                "SELECT rolname, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole, rolcanlogin "
                "FROM pg_roles WHERE rolname IN ('aeris_owner', 'aeris_app', 'aeris_auth')"
            )
        ).all()
    engine.dispose()
    assert {r[0] for r in rows} == {"aeris_owner", "aeris_app", "aeris_auth"}
    for name, sup, bypass, createdb, createrole, login in rows:
        assert not (sup or bypass or createdb or createrole), name
        assert login == (name != "aeris_auth"), name


def test_ownership_and_rls_flags(migrated_db: MigratedDb) -> None:
    engine = create_engine(migrated_db.admin_url)
    with engine.connect() as conn:
        tables = conn.execute(
            text(
                "SELECT c.relname, pg_get_userbyid(c.relowner), c.relrowsecurity, "
                "c.relforcerowsecurity FROM pg_class c "
                "JOIN pg_namespace n ON n.oid = c.relnamespace "
                "WHERE n.nspname = 'public' AND c.relkind = 'r' "
                "AND c.relname <> 'alembic_version'"
            )
        ).all()
        schema_owner = conn.execute(
            text("SELECT pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname = 'public'")
        ).scalar_one()
        funcs = conn.execute(
            text(
                "SELECT p.proname, pg_get_userbyid(p.proowner) FROM pg_proc p "
                "JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'"
            )
        ).all()
    engine.dispose()
    assert {t[0] for t in tables} == EXPECTED_TABLES
    for name, owner, rls, force in tables:
        assert owner == "aeris_owner", name
        assert rls and force, name  # ENABLE y FORCE en todas, incluida tenant
    assert schema_owner == "aeris_owner"
    owners = dict(funcs)
    for name in (
        "login_lookup",
        "record_login_failure",
        "reset_login_counter",
        "create_session",
        "resolve_session",
        "revoke_session",
    ):
        assert owners.pop(name) == "aeris_auth", name
    assert set(owners.values()) == {"aeris_owner"}


def test_privilege_matrix(migrated_db: MigratedDb) -> None:
    engine = create_engine(migrated_db.admin_url)

    def has(role: str, table: str, priv: str) -> bool:
        with engine.connect() as conn:
            return bool(
                conn.execute(
                    text("SELECT has_table_privilege(:r, :t, :p)"),
                    {"r": role, "t": f"public.{table}", "p": priv},
                ).scalar_one()
            )

    def has_col(role: str, table: str, column: str) -> bool:
        with engine.connect() as conn:
            return bool(
                conn.execute(
                    text("SELECT has_column_privilege(:r, :t, :c, 'SELECT')"),
                    {"r": role, "t": f"public.{table}", "c": column},
                ).scalar_one()
            )

    for table in EXPECTED_TABLES - {"wo_photo"}:  # 0010: wo_photo admite DELETE (antes de firmar)
        assert not has("aeris_app", table, "DELETE"), table
        assert not has("aeris_app", table, "TRUNCATE"), table
        assert not has("aeris_app", table, "REFERENCES"), table
        assert not has("aeris_app", table, "TRIGGER"), table
        # aeris_auth solo tiene permisos por columna (no a nivel de tabla), nunca DELETE.
        assert not has("aeris_auth", table, "INSERT"), table
        assert not has("aeris_auth", table, "UPDATE"), table
        assert not has("aeris_auth", table, "DELETE"), table
    for table in ("audit_log", "sync_operation", "wo_signature", "wo_report"):
        assert has("aeris_app", table, "SELECT") and has("aeris_app", table, "INSERT")
        assert not has("aeris_app", table, "UPDATE"), table
    assert has("aeris_app", "tenant", "SELECT")
    assert not has("aeris_app", "tenant", "INSERT")
    assert not has("aeris_app", "tenant", "UPDATE")  # solo por columnas, no a nivel de tabla
    assert all(has("aeris_app", "rls_probe", p) for p in ("SELECT", "INSERT", "UPDATE"))
    # 0007: aeris_app sin ningún acceso a credential (ni tabla ni columnas).
    for priv in ("SELECT", "INSERT", "UPDATE"):
        assert not has("aeris_app", "credential", priv), priv
    for column in ("id", "tenant_id", "user_id", "type", "number", "category", "expires_on"):
        assert not has_col("aeris_app", "credential", column), column
    # 0004 (V0): solo lectura e inserción; aeris_auth sin nada.
    for table in ("customer", "installation", "equipment"):
        assert has("aeris_app", table, "SELECT") and has("aeris_app", table, "INSERT"), table
        assert not has("aeris_app", table, "UPDATE"), table
        assert not has("aeris_auth", table, "SELECT"), table
    # 0005 (V0): work_order con UPDATE solo por columnas; wo_equipment solo lectura e inserción.
    for table in ("work_order", "wo_equipment"):
        assert has("aeris_app", table, "SELECT") and has("aeris_app", table, "INSERT"), table
        assert not has("aeris_app", table, "UPDATE"), table
        assert not has("aeris_auth", table, "SELECT"), table
    # PD1: app_user solo por columnas; auth_session solo lectura de metadatos (sin hash).
    # 0006: SELECT por columnas (sin password_hash, failed_login_count ni locked_until);
    # has_table_privilege solo es true con permiso de tabla completa.
    assert not has("aeris_app", "app_user", "SELECT")
    for column in (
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
    ):
        assert has_col("aeris_app", "app_user", column), column
    for column in ("password_hash", "failed_login_count", "locked_until"):
        assert not has_col("aeris_app", "app_user", column), column
    assert not has("aeris_app", "app_user", "UPDATE")
    assert not has("aeris_app", "app_user", "INSERT")
    assert not has("aeris_app", "auth_session", "SELECT")
    assert not has("aeris_app", "auth_session", "INSERT")
    # aeris_auth: nada de SELECT libre sobre app_user, solo columnas.
    assert not has("aeris_auth", "app_user", "SELECT")
    engine.dispose()


def test_app_cannot_update_delete_truncate_append_only_tables(migrated_db: MigratedDb) -> None:
    engine = create_engine(migrated_db.app_url)
    for table in ("audit_log", "sync_operation", "wo_signature", "wo_report"):
        for stmt in (
            f"UPDATE {table} SET tenant_id = tenant_id",
            f"DELETE FROM {table}",
            f"TRUNCATE {table}",
        ):
            with engine.connect() as conn, pytest.raises(ProgrammingError) as exc:
                conn.execute(text(stmt))
            assert "InsufficientPrivilege" in type(exc.value.orig).__name__, stmt
    engine.dispose()


def test_app_is_not_owner_nor_superuser(migrated_db: MigratedDb) -> None:
    engine = create_engine(migrated_db.app_url)
    with engine.connect() as conn:
        sup, bypass = conn.execute(
            text("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user")
        ).one()
        owned = conn.execute(
            text(
                "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace "
                "WHERE n.nspname = 'public' AND pg_get_userbyid(c.relowner) = current_user"
            )
        ).scalar_one()
        with pytest.raises(ProgrammingError):
            conn.execute(text("CREATE TABLE should_fail (x int)"))
    engine.dispose()
    assert (sup, bypass, owned) == (False, False, 0)


def test_checks_and_cross_tenant_foreign_keys(migrated_db: MigratedDb) -> None:
    engine = create_engine(migrated_db.owner_url)
    ta, tb = "00000000-0000-0000-0000-0000000000a1", "00000000-0000-0000-0000-0000000000b1"
    ua = "00000000-0000-0000-0000-0000000000a2"

    def run(tenant: str, stmt: str, **params: object) -> None:
        with engine.begin() as conn:
            conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": tenant})
            conn.execute(text(stmt), params)

    run(ta, "INSERT INTO tenant (id, name, tax_id) VALUES (:id, 'A', 'A-1')", id=ta)
    run(tb, "INSERT INTO tenant (id, name, tax_id) VALUES (:id, 'B', 'B-1')", id=tb)
    user_sql = (
        "INSERT INTO app_user (id, tenant_id, name, email, roles, language, pressure_unit) "
        "VALUES (:id, :t, 'U', :email, CAST(:roles AS text[]), :lang, 'bar')"
    )
    ok = {"id": ua, "t": ta, "email": "u@a.test", "roles": "{technician}", "lang": "es"}
    run(ta, user_sql, **ok)

    bad_cases = [
        {**ok, "id": "00000000-0000-0000-0000-0000000000a3", "email": "x@a.test", "roles": "{}"},
        {
            **ok,
            "id": "00000000-0000-0000-0000-0000000000a3",
            "email": "x@a.test",
            "roles": "{root}",
        },
        {
            **ok,
            "id": "00000000-0000-0000-0000-0000000000a3",
            "email": "x@a.test",
            "roles": "{admin,admin}",
        },
        {**ok, "id": "00000000-0000-0000-0000-0000000000a3", "email": "x@a.test", "lang": "fr"},
        {**ok, "id": "00000000-0000-0000-0000-0000000000a3", "email": "U@A.TEST"},  # lower(email)
    ]
    for case in bad_cases:
        with pytest.raises(IntegrityError):
            run(ta, user_sql, **case)
    # Sin DEFAULT en BD para language / pressure_unit (P11).
    with pytest.raises(IntegrityError):
        run(
            ta,
            "INSERT INTO app_user (tenant_id, name, email, roles) "
            "VALUES (:t, 'U', 'd@a.test', ARRAY['admin'])",
            t=ta,
        )

    cred = (
        "INSERT INTO credential (tenant_id, user_id, type, number, category) "
        "VALUES (:t, :u, :type, '123', :cat)"
    )
    run(ta, cred, t=ta, u=ua, type="gas", cat="any_load")
    with pytest.raises(IntegrityError):  # UNIQUE (tenant_id, user_id, type)
        run(ta, cred, t=ta, u=ua, type="gas", cat="under_3kg")
    with pytest.raises(IntegrityError):  # gas exige categoría
        run(ta, cred, t=ta, u=ua, type="gas", cat=None)
    with pytest.raises(IntegrityError):  # rite no admite categoría
        run(ta, cred, t=ta, u=ua, type="rite", cat="any_load")
    run(ta, cred, t=ta, u=ua, type="rite", cat=None)  # expires_on anulable
    # FK compuesta: una credencial de la empresa B no puede apuntar al usuario de A.
    with pytest.raises(IntegrityError):
        run(tb, cred, t=tb, u=ua, type="rite", cat=None)

    audit = (
        "INSERT INTO audit_log (tenant_id, user_id, entity, entity_id, action_type, "
        "delta_payload) VALUES (:t, :u, 'x', :e, 'create', CAST(:d AS jsonb))"
    )
    run(ta, audit, t=ta, u=None, e=ua, d="{}")  # user_id nulo permitido (sistema)
    with pytest.raises(IntegrityError):
        run(ta, audit, t=ta, u=None, e=ua, d="[]")  # debe ser objeto
    with pytest.raises(IntegrityError):
        run(tb, audit, t=tb, u=ua, e=ua, d="{}")  # usuario de otra empresa

    sync = (
        "INSERT INTO sync_operation (tenant_id, op_id, user_id, device_id, result, error_code) "
        "VALUES (:t, :op, :u, 'dev', :res, :err)"
    )
    op_id = "00000000-0000-0000-0000-0000000000c1"
    run(ta, sync, t=ta, op=op_id, u=ua, res="applied", err=None)
    with pytest.raises(IntegrityError):  # idempotencia
        run(ta, sync, t=ta, op=op_id, u=ua, res="duplicate", err=None)
    with pytest.raises(IntegrityError):  # rejected exige código
        run(
            ta,
            sync,
            t=ta,
            op="00000000-0000-0000-0000-0000000000c2",
            u=ua,
            res="rejected",
            err=None,
        )
    engine.dispose()


def test_every_table_with_tenant_id_has_forced_rls_and_a_policy(migrated_db: MigratedDb) -> None:
    engine = create_engine(migrated_db.admin_url)
    with engine.connect() as conn:
        rows = conn.execute(
            text(
                "SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity, "
                "(SELECT count(*) FROM pg_policy p WHERE p.polrelid = c.oid) "
                "FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace "
                "WHERE n.nspname = 'public' AND c.relkind = 'r' AND EXISTS ("
                "SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid "
                "AND a.attname = 'tenant_id' AND NOT a.attisdropped)"
            )
        ).all()
    engine.dispose()
    assert {r[0] for r in rows} == TENANT_TABLES
    for name, rls, force, policies in rows:
        assert rls and force and policies >= 1, name
