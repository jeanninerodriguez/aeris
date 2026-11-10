"""Autenticación (S1): sesión opaca en BD, bloqueo por intentos y funciones de login.

- app_user: columnas failed_login_count y locked_until.
- auth_session: sesión opaca; solo se guarda el hash SHA-256 (hex) del token.
- Funciones SECURITY DEFINER propiedad de aeris_auth: login_lookup (se sustituye por una versión
  que no devuelve cuentas bloqueadas, inactivas ni sin contraseña), record_login_failure,
  reset_login_counter, create_session, resolve_session y revoke_session.
- PD1: aeris_app pierde UPDATE de tabla completa sobre app_user y el INSERT de las columnas de
  credenciales; la contraseña y el bloqueo solo se tocan mediante funciones de BD.

Revision ID: 0002
Revises: 0001
"""

from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

LOCK_AFTER_FAILURES = 5
LOCK_MINUTES = 15  # ADR 0004, punto 6

# Las funciones que reciben la empresa comprueban además app.tenant_id si está fijado.
CTX_OK = "(public.app_tenant_id() IS NULL OR public.app_tenant_id() = {tenant})"

FUNCTIONS = (
    "record_login_failure(uuid, uuid)",
    "reset_login_counter(uuid, uuid)",
    "create_session(uuid, uuid, text, timestamptz)",
    "resolve_session(text)",
    "revoke_session(text)",
)

LOGIN_LOOKUP_V1 = """
CREATE OR REPLACE FUNCTION login_lookup(p_email text)
RETURNS TABLE (id uuid, tenant_id uuid, password_hash text, active boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT u.id, u.tenant_id, u.password_hash, u.active
    FROM public.app_user AS u
    WHERE lower(u.email) = lower(p_email)
$$;
"""

# Misma firma y mismas cuatro columnas. Solo devuelve cuentas que pueden intentar el login:
# activas, con contraseña y no bloqueadas. Inexistente, inactiva, invitada y bloqueada son
# indistinguibles (cero filas).
LOGIN_LOOKUP_V2 = """
CREATE OR REPLACE FUNCTION login_lookup(p_email text)
RETURNS TABLE (id uuid, tenant_id uuid, password_hash text, active boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT u.id, u.tenant_id, u.password_hash, u.active
    FROM public.app_user AS u
    WHERE lower(u.email) = lower(p_email)
      AND u.active
      AND u.password_hash IS NOT NULL
      AND (u.locked_until IS NULL OR u.locked_until <= now())
$$;
"""


def _schema() -> None:
    op.execute("""
    ALTER TABLE app_user
        ADD COLUMN failed_login_count integer NOT NULL DEFAULT 0,
        ADD COLUMN locked_until timestamptz,
        ADD CONSTRAINT app_user_failed_login_count_valid CHECK (failed_login_count >= 0)
    """)
    op.execute("""
    CREATE TABLE auth_session (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenant (id) ON DELETE RESTRICT,
        user_id uuid NOT NULL,
        token_hash text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        expires_at timestamptz NOT NULL,
        revoked_at timestamptz,
        CONSTRAINT auth_session_user_fk FOREIGN KEY (tenant_id, user_id)
            REFERENCES app_user (tenant_id, id) ON DELETE RESTRICT,
        CONSTRAINT auth_session_token_hash_key UNIQUE (token_hash),
        CONSTRAINT auth_session_token_hash_sha256 CHECK (token_hash ~ '^[0-9a-f]{64}$'),
        CONSTRAINT auth_session_expires_after_created CHECK (expires_at > created_at)
    )""")
    op.execute("CREATE INDEX auth_session_user_idx ON auth_session (tenant_id, user_id)")
    op.execute("CREATE INDEX auth_session_expires_idx ON auth_session (expires_at)")
    op.execute(
        "CREATE TRIGGER auth_session_set_updated_at BEFORE UPDATE ON auth_session "
        "FOR EACH ROW EXECUTE FUNCTION set_updated_at()"
    )


def _grants_and_policies() -> None:
    # PD1: la app mantiene el perfil; no toca credenciales ni bloqueo.
    op.execute("REVOKE UPDATE, INSERT ON app_user FROM aeris_app")
    op.execute(
        "GRANT UPDATE (name, language, pressure_unit, roles, active) ON app_user TO aeris_app"
    )
    op.execute(
        "GRANT INSERT (id, tenant_id, name, email, active, roles, language, pressure_unit) "
        "ON app_user TO aeris_app"
    )

    # auth_session: la app solo ve metadatos de su empresa; el hash y toda escritura, por funciones.
    op.execute("REVOKE ALL ON auth_session FROM PUBLIC")
    op.execute(
        "GRANT SELECT (id, tenant_id, user_id, created_at, updated_at, expires_at, revoked_at) "
        "ON auth_session TO aeris_app"
    )
    op.execute("ALTER TABLE auth_session ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE auth_session FORCE ROW LEVEL SECURITY")
    op.execute(
        "CREATE POLICY tenant_isolation ON auth_session FOR ALL TO aeris_app, aeris_owner "
        "USING (tenant_id = (SELECT app_tenant_id())) "
        "WITH CHECK (tenant_id = (SELECT app_tenant_id()))"
    )

    # aeris_auth (dueño de las funciones): solo lo imprescindible, por columna.
    op.execute(
        "GRANT SELECT (name, roles, language, failed_login_count, locked_until) "
        "ON app_user TO aeris_auth"
    )
    op.execute("GRANT UPDATE (failed_login_count, locked_until) ON app_user TO aeris_auth")
    op.execute(
        "CREATE POLICY auth_lockout ON app_user FOR UPDATE TO aeris_auth "
        "USING (true) WITH CHECK (true)"
    )
    op.execute(
        "GRANT SELECT (id, tenant_id, user_id, token_hash, expires_at, revoked_at) "
        "ON auth_session TO aeris_auth"
    )
    op.execute(
        "GRANT INSERT (tenant_id, user_id, token_hash, expires_at) ON auth_session TO aeris_auth"
    )
    op.execute("GRANT UPDATE (revoked_at) ON auth_session TO aeris_auth")
    op.execute("CREATE POLICY auth_select ON auth_session FOR SELECT TO aeris_auth USING (true)")
    op.execute(
        "CREATE POLICY auth_insert ON auth_session FOR INSERT TO aeris_auth WITH CHECK (true)"
    )
    op.execute(
        "CREATE POLICY auth_revoke ON auth_session FOR UPDATE TO aeris_auth "
        "USING (true) WITH CHECK (true)"
    )
    # Solo para auditar el bloqueo de una cuenta; sin SELECT, UPDATE ni DELETE.
    op.execute(
        "GRANT INSERT (tenant_id, user_id, entity, entity_id, action_type, delta_payload) "
        "ON audit_log TO aeris_auth"
    )
    op.execute("CREATE POLICY auth_insert ON audit_log FOR INSERT TO aeris_auth WITH CHECK (true)")


def _functions() -> None:
    ctx_t = CTX_OK.format(tenant="p_tenant_id")
    op.execute("GRANT CREATE ON SCHEMA public TO aeris_auth")
    op.execute("SET LOCAL ROLE aeris_auth")
    op.execute(LOGIN_LOOKUP_V2)

    # Un solo UPDATE atómico. No cuenta fallos de cuentas bloqueadas (en vigor), inactivas ni
    # sin contraseña. Si el bloqueo ya caducó, el contador reinicia en 1. Al llegar al
    # límite fija locked_until y deja un asiento de auditoría (sin datos de la contraseña).
    op.execute(f"""
    CREATE FUNCTION record_login_failure(p_user_id uuid, p_tenant_id uuid)
    RETURNS TABLE (new_failed_count integer, new_locked_until timestamptz)
    LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    DECLARE
        v_count integer;
        v_locked timestamptz;
    BEGIN
        IF NOT {ctx_t} THEN
            RETURN;
        END IF;
        UPDATE public.app_user AS u SET
            failed_login_count = CASE
                WHEN u.locked_until IS NOT NULL THEN 1 ELSE u.failed_login_count + 1 END,
            locked_until = CASE
                WHEN u.locked_until IS NULL AND u.failed_login_count + 1 >= {LOCK_AFTER_FAILURES}
                    THEN now() + interval '{LOCK_MINUTES} minutes'
                ELSE NULL END
        WHERE u.id = p_user_id AND u.tenant_id = p_tenant_id
          AND u.active AND u.password_hash IS NOT NULL
          AND (u.locked_until IS NULL OR u.locked_until <= now())
        RETURNING u.failed_login_count, u.locked_until INTO v_count, v_locked;
        IF NOT FOUND THEN
            RETURN;
        END IF;
        IF v_locked IS NOT NULL THEN
            INSERT INTO public.audit_log
                (tenant_id, user_id, entity, entity_id, action_type, delta_payload)
            VALUES (p_tenant_id, p_user_id, 'app_user', p_user_id, 'login_locked',
                    jsonb_build_object('failed_login_count', v_count, 'locked_until', v_locked));
        END IF;
        new_failed_count := v_count;
        new_locked_until := v_locked;
        RETURN NEXT;
    END
    $$;
    """)
    op.execute(f"""
    CREATE FUNCTION reset_login_counter(p_user_id uuid, p_tenant_id uuid) RETURNS void
    LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
        UPDATE public.app_user AS u SET failed_login_count = 0, locked_until = NULL
        WHERE u.id = p_user_id AND u.tenant_id = p_tenant_id
          AND (u.failed_login_count <> 0 OR u.locked_until IS NOT NULL)
          AND {ctx_t}
    $$;
    """)
    # Devuelve el id de la sesión, o NULL si el usuario no es de esa empresa, está inactivo o
    # no tiene contraseña. expires_at lo calcula la API (23:59 Europe/Madrid, en UTC).
    op.execute(f"""
    CREATE FUNCTION create_session(
        p_tenant_id uuid, p_user_id uuid, p_token_hash text, p_expires_at timestamptz)
    RETURNS uuid
    LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
        INSERT INTO public.auth_session (tenant_id, user_id, token_hash, expires_at)
        SELECT u.tenant_id, u.id, p_token_hash, p_expires_at
        FROM public.app_user AS u
        WHERE u.id = p_user_id AND u.tenant_id = p_tenant_id
          AND u.active AND u.password_hash IS NOT NULL
          AND {ctx_t}
        RETURNING id
    $$;
    """)
    op.execute(f"""
    CREATE FUNCTION resolve_session(p_token_hash text)
    RETURNS TABLE (
        user_id uuid, tenant_id uuid, roles text[], active boolean, name text, language text)
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
        SELECT u.id, u.tenant_id, u.roles, u.active, u.name, u.language
        FROM public.auth_session AS s
        JOIN public.app_user AS u ON u.tenant_id = s.tenant_id AND u.id = s.user_id
        WHERE s.token_hash = p_token_hash
          AND s.revoked_at IS NULL AND s.expires_at > now()
          AND u.active
          AND {CTX_OK.format(tenant="s.tenant_id")}
    $$;
    """)
    op.execute(f"""
    CREATE FUNCTION revoke_session(p_token_hash text) RETURNS boolean
    LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
        WITH r AS (
            UPDATE public.auth_session AS s SET revoked_at = now()
            WHERE s.token_hash = p_token_hash AND s.revoked_at IS NULL
              AND {CTX_OK.format(tenant="s.tenant_id")}
            RETURNING 1)
        SELECT EXISTS (SELECT 1 FROM r)
    $$;
    """)
    # Los permisos de una función los cambia su propietario (aeris_auth).
    for fn in FUNCTIONS:
        op.execute(f"REVOKE EXECUTE ON FUNCTION {fn} FROM PUBLIC")
        op.execute(f"GRANT EXECUTE ON FUNCTION {fn} TO aeris_app")
    op.execute("RESET ROLE")
    op.execute("REVOKE CREATE ON SCHEMA public FROM aeris_auth")


def upgrade() -> None:
    _schema()
    _grants_and_policies()
    _functions()


def downgrade() -> None:
    op.execute("GRANT CREATE ON SCHEMA public TO aeris_auth")
    op.execute("SET LOCAL ROLE aeris_auth")
    for fn in FUNCTIONS:
        op.execute(f"DROP FUNCTION {fn}")
    op.execute(LOGIN_LOOKUP_V1)
    op.execute("RESET ROLE")
    op.execute("REVOKE CREATE ON SCHEMA public FROM aeris_auth")
    op.execute("DROP POLICY auth_insert ON audit_log")
    op.execute("REVOKE INSERT ON audit_log FROM aeris_auth")
    op.execute("DROP TABLE auth_session")
    op.execute("DROP POLICY auth_lockout ON app_user")
    op.execute("REVOKE UPDATE (failed_login_count, locked_until) ON app_user FROM aeris_auth")
    op.execute(
        "REVOKE SELECT (name, roles, language, failed_login_count, locked_until) "
        "ON app_user FROM aeris_auth"
    )
    op.execute("ALTER TABLE app_user DROP CONSTRAINT app_user_failed_login_count_valid")
    op.execute("ALTER TABLE app_user DROP COLUMN failed_login_count, DROP COLUMN locked_until")
    op.execute("REVOKE UPDATE, INSERT ON app_user FROM aeris_app")
    op.execute("GRANT INSERT, UPDATE ON app_user TO aeris_app")
