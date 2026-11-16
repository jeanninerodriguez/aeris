"""aeris_app pierde todo acceso a credential (mínimo privilegio).

Fuente: plan 0007 aprobado (decisión M1 de la revisión del 13/11, confirmada por la fundadora).

La 0001 concedió SELECT, INSERT y UPDATE de tabla completa sobre credential a aeris_app. Los
certificados están fuera de V0: la API no los lee ni escribe (solo el modelo `Credential` los
declara, sin relaciones con AppUser). Esta migración retira todos los permisos, sin conceder
ninguna columna. El módulo de usuarios concederá lo que necesite en su propia migración.

Permisos resultantes de aeris_app sobre credential: ninguno (ni tabla ni columnas).

No cambia:
- Políticas RLS, FORCE ROW LEVEL SECURITY, claves foráneas, índices ni triggers.
- aeris_auth, que no tenía permisos sobre credential.
- Datos: no transforma ni borra filas.

Downgrade: devuelve exactamente el estado de la 0001 (SELECT, INSERT, UPDATE de tabla completa).

Revision ID: 0007
Revises: 0006
"""

from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("REVOKE ALL ON credential FROM aeris_app")


def downgrade() -> None:
    op.execute("GRANT SELECT, INSERT, UPDATE ON credential TO aeris_app")
