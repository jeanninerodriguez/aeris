"""aeris_app pierde el SELECT de tabla completa sobre app_user (mínimo privilegio).

Fuente: plan 0006 aprobado (decisión confirmada por la fundadora).

La 0001 concedió SELECT de tabla completa sobre app_user a aeris_app, lo que incluía
password_hash. La contraseña solo se comprueba en funciones de BD de aeris_auth (SECURITY
DEFINER), así que la API no necesita leerla. Esta migración sustituye ese permiso por un SELECT
por columnas, para que una inyección SQL o un `select(AppUser)` descuidado no puedan exponer
hashes ni el estado de fuerza bruta.

Permisos resultantes de aeris_app sobre app_user:
- SELECT solo en: id, tenant_id, name, email, active, roles, language, pressure_unit,
  created_at, updated_at.
- Sin SELECT en password_hash, failed_login_count ni locked_until. Si más adelante el módulo
  `users` debe mostrar «bloqueada», una migración posterior concederá solo locked_until.

No cambia:
- Los GRANT de UPDATE e INSERT por columna de la 0002 (REVOKE SELECT no los afecta).
- Ningún permiso de aeris_auth: sus funciones siguen leyendo con los suyos.
- Políticas RLS, claves foráneas ni triggers. No transforma ni borra datos.

Downgrade: revoca el SELECT por columnas y devuelve el SELECT de tabla completa.

Revision ID: 0006
Revises: 0005
"""

from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None

SELECTABLE_COLUMNS = (
    "id, tenant_id, name, email, active, roles, language, pressure_unit, created_at, updated_at"
)


def upgrade() -> None:
    op.execute("REVOKE SELECT ON app_user FROM aeris_app")
    op.execute(f"GRANT SELECT ({SELECTABLE_COLUMNS}) ON app_user TO aeris_app")


def downgrade() -> None:
    op.execute(f"REVOKE SELECT ({SELECTABLE_COLUMNS}) ON app_user FROM aeris_app")
    op.execute("GRANT SELECT ON app_user TO aeris_app")
