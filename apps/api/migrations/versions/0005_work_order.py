"""work_order y wo_equipment (versión mínima V0 de la OT y su máquina de estados).

Fuente: docs/db/er.md 2.13 y 2.14; plan S3 aprobado.

Fuera de V0 (llegan con migraciones posteriores):
- work_order: result, next_action_*, photo_*, not_done_reason, cancellation_*,
  origin_work_order_id, effective_minutes y technical_notes (campos de cierre).
- wo_equipment: template_code, template_version (llegan con checklists), result y
  next_review_date.
- Borrado lógico y cualquier DELETE: la API no borra OT; se cancelan por transición.

Cambia también `equipment`: UNIQUE (tenant_id, id, installation_id), pendiente desde 0004. Hace
falta para la FK compuesta de wo_equipment, que obliga a que todos los equipos de una OT sean de
la instalación de la OT. Es una restricción nueva sobre datos existentes: no transforma ni borra
filas y no puede fallar porque `id` ya es único.

Permisos de aeris_app (mínimos):
- work_order: SELECT e INSERT; UPDATE solo en las columnas que cambian las transiciones
  (status, assigned_technician_id, scheduled_date, assigned_at, started_at, submitted_at,
  closed_at, unlocked_blocks). No puede cambiar id, tenant_id, installation_id, type ni
  created_by. Sin DELETE.
- wo_equipment: SELECT e INSERT.
aeris_auth no recibe nada. Convenciones de 0004: FKs compuestas con ON DELETE RESTRICT, RLS
ENABLE + FORCE con la política tenant_isolation, REVOKE ALL FROM PUBLIC y set_updated_at.

Longitudes máximas (CHECK char_length): decisión por defecto contra abusos (reason 2000,
description 5000); se pueden subir con una migración nueva.

Revision ID: 0005
Revises: 0004
"""

from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None

TABLES = ("work_order", "wo_equipment")
TENANT_OF_ROW = "tenant_id = (SELECT app_tenant_id())"
UPDATABLE_COLUMNS = (
    "status, assigned_technician_id, scheduled_date, assigned_at, started_at, "
    "submitted_at, closed_at, unlocked_blocks"
)


def _tables() -> None:
    op.execute(
        "ALTER TABLE equipment ADD CONSTRAINT equipment_tenant_id_id_installation_key "
        "UNIQUE (tenant_id, id, installation_id)"
    )

    op.execute("""
    CREATE TABLE work_order (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenant (id) ON DELETE RESTRICT,
        installation_id uuid NOT NULL,
        type text NOT NULL,
        status text NOT NULL,
        assigned_technician_id uuid,
        scheduled_date date,
        involves_refrigerant boolean NOT NULL,
        has_checklist boolean NOT NULL,
        criticality text,
        reason text,
        description text,
        created_by uuid NOT NULL,
        assigned_at timestamptz,
        started_at timestamptz,
        submitted_at timestamptz,
        closed_at timestamptz,
        unlocked_blocks text[] NOT NULL DEFAULT '{}',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT work_order_installation_fk FOREIGN KEY (tenant_id, installation_id)
            REFERENCES installation (tenant_id, id) ON DELETE RESTRICT,
        CONSTRAINT work_order_technician_fk FOREIGN KEY (tenant_id, assigned_technician_id)
            REFERENCES app_user (tenant_id, id) ON DELETE RESTRICT,
        CONSTRAINT work_order_created_by_fk FOREIGN KEY (tenant_id, created_by)
            REFERENCES app_user (tenant_id, id) ON DELETE RESTRICT,
        CONSTRAINT work_order_type_valid CHECK (
            type IN ('preventive', 'corrective', 'installation')),
        CONSTRAINT work_order_status_valid CHECK (status IN (
            'pending', 'assigned', 'in_progress', 'pending_approval', 'completed',
            'cancelled')),
        CONSTRAINT work_order_criticality_valid CHECK (
            criticality IN ('low', 'medium', 'high')),
        CONSTRAINT work_order_unlocked_blocks_valid CHECK (
            unlocked_blocks <@ ARRAY['photos', 'measurements', 'observations', 'materials']),
        CONSTRAINT work_order_reason_len CHECK (char_length(reason) <= 2000),
        CONSTRAINT work_order_description_len CHECK (char_length(description) <= 5000),
        CONSTRAINT work_order_tenant_id_id_key UNIQUE (tenant_id, id),
        CONSTRAINT work_order_tenant_id_id_installation_key
            UNIQUE (tenant_id, id, installation_id)
    )""")
    op.execute(
        "CREATE INDEX work_order_tenant_status_date_idx "
        "ON work_order (tenant_id, status, scheduled_date)"
    )
    op.execute(
        "CREATE INDEX work_order_tenant_technician_status_idx "
        "ON work_order (tenant_id, assigned_technician_id, status)"
    )
    op.execute(
        "CREATE INDEX work_order_tenant_installation_idx ON work_order (tenant_id, installation_id)"
    )

    op.execute("""
    CREATE TABLE wo_equipment (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenant (id) ON DELETE RESTRICT,
        work_order_id uuid NOT NULL,
        equipment_id uuid NOT NULL,
        installation_id uuid NOT NULL,
        position integer NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT wo_equipment_work_order_fk
            FOREIGN KEY (tenant_id, work_order_id, installation_id)
            REFERENCES work_order (tenant_id, id, installation_id) ON DELETE RESTRICT,
        CONSTRAINT wo_equipment_equipment_fk
            FOREIGN KEY (tenant_id, equipment_id, installation_id)
            REFERENCES equipment (tenant_id, id, installation_id) ON DELETE RESTRICT,
        CONSTRAINT wo_equipment_position_positive CHECK (position > 0),
        CONSTRAINT wo_equipment_tenant_work_order_equipment_key
            UNIQUE (tenant_id, work_order_id, equipment_id)
    )""")
    op.execute(
        "CREATE INDEX wo_equipment_tenant_equipment_idx ON wo_equipment (tenant_id, equipment_id)"
    )

    for table in TABLES:
        op.execute(
            f"CREATE TRIGGER {table}_set_updated_at BEFORE UPDATE ON {table} "
            "FOR EACH ROW EXECUTE FUNCTION set_updated_at()"
        )


def _grants_and_rls() -> None:
    for table in TABLES:
        op.execute(f"REVOKE ALL ON {table} FROM PUBLIC")
        op.execute(f"GRANT SELECT, INSERT ON {table} TO aeris_app")
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(
            f"CREATE POLICY tenant_isolation ON {table} FOR ALL TO aeris_app, aeris_owner "
            f"USING ({TENANT_OF_ROW}) WITH CHECK ({TENANT_OF_ROW})"
        )
    # Solo las columnas que cambian las transiciones; el resto es inmutable para la API.
    op.execute(f"GRANT UPDATE ({UPDATABLE_COLUMNS}) ON work_order TO aeris_app")


def upgrade() -> None:
    _tables()
    _grants_and_rls()


def downgrade() -> None:
    for table in reversed(TABLES):
        op.execute(f"DROP TABLE {table}")
    op.execute("ALTER TABLE equipment DROP CONSTRAINT equipment_tenant_id_id_installation_key")
