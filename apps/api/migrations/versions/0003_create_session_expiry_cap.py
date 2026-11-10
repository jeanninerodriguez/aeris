"""create_session rechaza un expires_at fuera de (now(), now() + 24 h].

Tope defensivo: la API calcula la caducidad (23:59 Europe/Madrid), la BD solo impide valores
absurdos. El límite superior es inclusivo. El error es SQLSTATE 22023 con el mensaje
'invalid_session_expiry'. Misma firma, permisos y propietario que en 0002.

Revision ID: 0003
Revises: 0002
"""

from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

CTX_OK = "(public.app_tenant_id() IS NULL OR public.app_tenant_id() = p_tenant_id)"

V2 = f"""
CREATE OR REPLACE FUNCTION create_session(
    p_tenant_id uuid, p_user_id uuid, p_token_hash text, p_expires_at timestamptz)
RETURNS uuid
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    INSERT INTO public.auth_session (tenant_id, user_id, token_hash, expires_at)
    SELECT u.tenant_id, u.id, p_token_hash, p_expires_at
    FROM public.app_user AS u
    WHERE u.id = p_user_id AND u.tenant_id = p_tenant_id
      AND u.active AND u.password_hash IS NOT NULL
      AND {CTX_OK}
    RETURNING id
$$;
"""

V3 = f"""
CREATE OR REPLACE FUNCTION create_session(
    p_tenant_id uuid, p_user_id uuid, p_token_hash text, p_expires_at timestamptz)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_id uuid;
BEGIN
    IF p_expires_at IS NULL OR p_expires_at <= now()
       OR p_expires_at > now() + interval '24 hours' THEN
        RAISE EXCEPTION 'invalid_session_expiry' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.auth_session (tenant_id, user_id, token_hash, expires_at)
    SELECT u.tenant_id, u.id, p_token_hash, p_expires_at
    FROM public.app_user AS u
    WHERE u.id = p_user_id AND u.tenant_id = p_tenant_id
      AND u.active AND u.password_hash IS NOT NULL
      AND {CTX_OK}
    RETURNING id INTO v_id;
    RETURN v_id;
END
$$;
"""


def _replace(sql: str) -> None:
    op.execute("GRANT CREATE ON SCHEMA public TO aeris_auth")
    op.execute("SET LOCAL ROLE aeris_auth")
    op.execute(sql)
    op.execute("RESET ROLE")
    op.execute("REVOKE CREATE ON SCHEMA public FROM aeris_auth")


def upgrade() -> None:
    _replace(V3)


def downgrade() -> None:
    _replace(V2)
