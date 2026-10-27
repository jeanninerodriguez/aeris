"""Migración inicial: tenant, app_user, credential, audit_log, sync_operation, rls_probe.

Incluye roles y permisos (T05), funciones auxiliares y políticas RLS (ENABLE + FORCE).
Los roles (aeris_owner, aeris_app, aeris_auth) los crea scripts/provision_roles.py antes de migrar.

Revision ID: 0001
Revises:
"""

from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None

TENANT_TABLES = ("app_user", "credential", "audit_log", "sync_operation", "rls_probe")
ALL_TABLES = ("tenant", *TENANT_TABLES)
TENANT_OF_ROW = "tenant_id = (SELECT app_tenant_id())"


def _check_roles() -> None:
    op.execute("""
    DO $$
    BEGIN
        IF current_user <> 'aeris_owner' THEN
            RAISE EXCEPTION
                'Ejecuta las migraciones como aeris_owner (rol actual: %). Ver infra/README.md.',
                current_user;
        END IF;
        IF (SELECT count(*) FROM pg_roles WHERE rolname IN ('aeris_app', 'aeris_auth')) <> 2 THEN
            RAISE EXCEPTION
                'Faltan los roles aeris_app o aeris_auth. Ejecuta scripts/provision_roles.py.';
        END IF;
        IF EXISTS (
            SELECT 1 FROM pg_roles
            WHERE rolname IN ('aeris_owner', 'aeris_app', 'aeris_auth')
              AND (rolsuper OR rolbypassrls)
        ) THEN
            RAISE EXCEPTION 'Los roles de Aeris no pueden ser superusuario ni BYPASSRLS.';
        END IF;
    END
    $$;
    """)


def _functions() -> None:
    op.execute("""
    CREATE FUNCTION set_updated_at() RETURNS trigger
    LANGUAGE plpgsql SET search_path = pg_catalog AS $$
    BEGIN
        NEW.updated_at = now();
        RETURN NEW;
    END
    $$;
    """)
    # Valor del tenant de la transacción; NULL si no está fijado (fail-closed en las políticas).
    op.execute("""
    CREATE FUNCTION app_tenant_id() RETURNS uuid
    LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
        SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid
    $$;
    """)
    # Un CHECK no admite subconsultas: función auxiliar inmutable.
    op.execute("""
    CREATE FUNCTION roles_are_valid(r text[]) RETURNS boolean
    LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
        SELECT coalesce(
            cardinality(r) > 0
            AND r <@ ARRAY['admin', 'manager', 'technician']
            AND cardinality(r) = (SELECT count(DISTINCT x) FROM unnest(r) AS x),
            false)
    $$;
    """)
    for fn in ("set_updated_at()", "app_tenant_id()", "roles_are_valid(text[])"):
        op.execute(f"REVOKE EXECUTE ON FUNCTION {fn} FROM PUBLIC")
        op.execute(f"GRANT EXECUTE ON FUNCTION {fn} TO aeris_app, aeris_auth")


def _tables() -> None:
    op.execute("""
    CREATE TABLE tenant (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name text NOT NULL,
        tax_id text NOT NULL,
        logo_key text,
        auto_approval_enabled boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT tenant_name_not_blank CHECK (btrim(name) <> ''),
        CONSTRAINT tenant_tax_id_not_blank CHECK (btrim(tax_id) <> ''),
        CONSTRAINT tenant_tax_id_key UNIQUE (tax_id)
    )""")

    # Sin DEFAULT en language ni pressure_unit (P11, cerrada 27/10/2026): los fija la aplicación.
    op.execute("""
    CREATE TABLE app_user (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenant (id) ON DELETE RESTRICT,
        name text NOT NULL,
        email text NOT NULL,
        password_hash text,
        active boolean NOT NULL DEFAULT true,
        roles text[] NOT NULL,
        language text NOT NULL,
        pressure_unit text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT app_user_name_not_blank CHECK (btrim(name) <> ''),
        CONSTRAINT app_user_email_not_blank CHECK (btrim(email) <> ''),
        CONSTRAINT app_user_roles_valid CHECK (roles_are_valid(roles)),
        CONSTRAINT app_user_language_valid CHECK (language IN ('es', 'en')),
        CONSTRAINT app_user_pressure_unit_valid CHECK (pressure_unit IN ('bar', 'psi')),
        CONSTRAINT app_user_tenant_id_id_key UNIQUE (tenant_id, id)
    )""")
    # P10: un email pertenece a una sola empresa (único global, sin tenant_id).
    op.execute("CREATE UNIQUE INDEX app_user_email_lower_key ON app_user (lower(email))")
    op.execute("CREATE INDEX app_user_tenant_active_idx ON app_user (tenant_id, active)")

    # P12 (cerrada 27/10/2026): una credencial por tipo y usuario; expires_on anulable.
    op.execute("""
    CREATE TABLE credential (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenant (id) ON DELETE RESTRICT,
        user_id uuid NOT NULL,
        type text NOT NULL,
        number text NOT NULL,
        category text,
        expires_on date,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT credential_user_fk FOREIGN KEY (tenant_id, user_id)
            REFERENCES app_user (tenant_id, id) ON DELETE RESTRICT,
        CONSTRAINT credential_type_valid CHECK (type IN ('gas', 'rite')),
        CONSTRAINT credential_number_not_blank CHECK (btrim(number) <> ''),
        CONSTRAINT credential_category_valid CHECK (category IN ('any_load', 'under_3kg')),
        CONSTRAINT credential_category_by_type CHECK (
            (type = 'gas' AND category IS NOT NULL) OR (type = 'rite' AND category IS NULL)),
        CONSTRAINT credential_tenant_user_type_key UNIQUE (tenant_id, user_id, type)
    )""")
    op.execute("CREATE INDEX credential_tenant_expires_idx ON credential (tenant_id, expires_on)")

    op.execute("""
    CREATE TABLE audit_log (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenant (id) ON DELETE RESTRICT,
        user_id uuid,
        timestamp_utc timestamptz NOT NULL DEFAULT now(),
        entity text NOT NULL,
        entity_id uuid NOT NULL,
        action_type text NOT NULL,
        delta_payload jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT audit_log_user_fk FOREIGN KEY (tenant_id, user_id)
            REFERENCES app_user (tenant_id, id) ON DELETE RESTRICT,
        CONSTRAINT audit_log_entity_not_blank CHECK (btrim(entity) <> ''),
        CONSTRAINT audit_log_action_type_not_blank CHECK (btrim(action_type) <> ''),
        CONSTRAINT audit_log_delta_is_object CHECK (jsonb_typeof(delta_payload) = 'object')
    )""")
    op.execute(
        "CREATE INDEX audit_log_entity_idx "
        "ON audit_log (tenant_id, entity, entity_id, timestamp_utc)"
    )
    op.execute("CREATE INDEX audit_log_tenant_ts_idx ON audit_log (tenant_id, timestamp_utc)")

    op.execute("""
    CREATE TABLE sync_operation (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenant (id) ON DELETE RESTRICT,
        op_id uuid NOT NULL,
        user_id uuid NOT NULL,
        device_id text NOT NULL,
        received_at timestamptz NOT NULL DEFAULT now(),
        result text NOT NULL,
        error_code text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT sync_operation_user_fk FOREIGN KEY (tenant_id, user_id)
            REFERENCES app_user (tenant_id, id) ON DELETE RESTRICT,
        CONSTRAINT sync_operation_device_not_blank CHECK (btrim(device_id) <> ''),
        CONSTRAINT sync_operation_result_valid CHECK (
            result IN ('applied', 'duplicate', 'rejected')),
        CONSTRAINT sync_operation_rejected_has_code CHECK (
            result <> 'rejected' OR error_code IS NOT NULL),
        CONSTRAINT sync_operation_tenant_op_key UNIQUE (tenant_id, op_id)
    )""")
    op.execute(
        "CREATE INDEX sync_operation_user_idx ON sync_operation (tenant_id, user_id, received_at)"
    )

    op.execute("""
    CREATE TABLE rls_probe (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenant (id) ON DELETE RESTRICT,
        note text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
    )""")

    # Solo las tablas modificables llevan trigger; audit_log y sync_operation son de solo
    # inserción (updated_at = created_at). Sin trigger anti-UPDATE/DELETE (decisión 27/10/2026).
    for table in ("tenant", "app_user", "credential", "rls_probe"):
        op.execute(
            f"CREATE TRIGGER {table}_set_updated_at BEFORE UPDATE ON {table} "
            "FOR EACH ROW EXECUTE FUNCTION set_updated_at()"
        )


def _grants() -> None:
    op.execute("REVOKE ALL ON SCHEMA public FROM PUBLIC")
    op.execute("GRANT USAGE ON SCHEMA public TO aeris_app, aeris_auth")
    for table in ALL_TABLES:
        op.execute(f"REVOKE ALL ON {table} FROM PUBLIC")
    op.execute("GRANT SELECT ON tenant TO aeris_app")
    op.execute("GRANT UPDATE (name, logo_key, auto_approval_enabled) ON tenant TO aeris_app")
    for table in ("app_user", "credential", "rls_probe"):
        op.execute(f"GRANT SELECT, INSERT, UPDATE ON {table} TO aeris_app")
    for table in ("audit_log", "sync_operation"):
        op.execute(f"GRANT SELECT, INSERT ON {table} TO aeris_app")
    # Solo lo imprescindible para login_lookup (nunca SELECT libre).
    op.execute(
        "GRANT SELECT (id, tenant_id, email, password_hash, active) ON app_user TO aeris_auth"
    )


def _rls() -> None:
    for table in ALL_TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
    # Las políticas incluyen a aeris_owner (sin BYPASSRLS): para dar de alta una empresa fija
    # primero app.tenant_id con el UUID de la empresa nueva.
    roles = "aeris_app, aeris_owner"
    op.execute(
        f"CREATE POLICY tenant_isolation ON tenant FOR ALL TO {roles} "
        "USING (id = (SELECT app_tenant_id())) WITH CHECK (id = (SELECT app_tenant_id()))"
    )
    for table in ("app_user", "credential", "rls_probe"):
        op.execute(
            f"CREATE POLICY tenant_isolation ON {table} FOR ALL TO {roles} "
            f"USING ({TENANT_OF_ROW}) WITH CHECK ({TENANT_OF_ROW})"
        )
    # Solo inserción: políticas de SELECT e INSERT; sin política de UPDATE ni DELETE.
    for table in ("audit_log", "sync_operation"):
        op.execute(
            f"CREATE POLICY tenant_select ON {table} FOR SELECT TO {roles} USING ({TENANT_OF_ROW})"
        )
        op.execute(
            f"CREATE POLICY tenant_insert ON {table} FOR INSERT TO {roles} "
            f"WITH CHECK ({TENANT_OF_ROW})"
        )
    # login_lookup lee app_user sin contexto de empresa (P10); solo SELECT y solo sus columnas.
    op.execute("CREATE POLICY auth_lookup ON app_user FOR SELECT TO aeris_auth USING (true)")


def _login_lookup() -> None:
    # La función se crea como aeris_auth (aeris_owner puede hacer SET ROLE, sin heredar).
    op.execute("GRANT CREATE ON SCHEMA public TO aeris_auth")
    op.execute("SET LOCAL ROLE aeris_auth")
    op.execute("""
    CREATE FUNCTION login_lookup(p_email text)
    RETURNS TABLE (id uuid, tenant_id uuid, password_hash text, active boolean)
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
        SELECT u.id, u.tenant_id, u.password_hash, u.active
        FROM public.app_user AS u
        WHERE lower(u.email) = lower(p_email)
    $$;
    """)
    op.execute("REVOKE EXECUTE ON FUNCTION login_lookup(text) FROM PUBLIC")
    op.execute("GRANT EXECUTE ON FUNCTION login_lookup(text) TO aeris_app")
    op.execute("RESET ROLE")
    op.execute("REVOKE CREATE ON SCHEMA public FROM aeris_auth")


def upgrade() -> None:
    _check_roles()
    _functions()
    _tables()
    _grants()
    _rls()
    _login_lookup()


def downgrade() -> None:
    op.execute("SET LOCAL ROLE aeris_auth")
    op.execute("DROP FUNCTION login_lookup(text)")
    op.execute("RESET ROLE")
    for table in reversed(ALL_TABLES):
        op.execute(f"DROP TABLE {table}")
    op.execute("DROP FUNCTION roles_are_valid(text[])")
    op.execute("DROP FUNCTION app_tenant_id()")
    op.execute("DROP FUNCTION set_updated_at()")
    # Estado previo: PostgreSQL 15+ concede USAGE de public a PUBLIC.
    op.execute("REVOKE USAGE ON SCHEMA public FROM aeris_app, aeris_auth")
    op.execute("GRANT USAGE ON SCHEMA public TO PUBLIC")
