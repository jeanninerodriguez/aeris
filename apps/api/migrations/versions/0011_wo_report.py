"""wo_report (informe definitivo de la OT) y work_order.approved_by (S8).

Fuente: Definición del aplicativo §7 (tabla `report`: OT, tipo, clave del PDF, generado_en) y §10
(informe definitivo al pasar a Finalizada); CLAUDE.md reglas 7.1 y 7.5; ADR 0009 y 0010.

Decisiones:
- `work_order.approved_by` (nullable): quién aprobó. Se rellena al aprobar (T9). Sin CHECK: las OT
  ya finalizadas antes de esta migración quedan en NULL. El CHECK (no nulo si `completed`) va al
  backlog. FK compuesta (tenant_id, approved_by) hacia app_user, ON DELETE RESTRICT; con
  MATCH SIMPLE, NULL no se comprueba. aeris_app recibe UPDATE solo en esa columna, además de las
  que ya tenía (0005).
- `wo_report`: una fila por informe. Hoy solo `kind = 'final'` (el provisional queda fuera de S8)
  y un solo informe final por OT (UNIQUE tenant, OT, kind). `storage_key` empieza siempre por
  `{tenant_id}/` (CHECK) y es única; la genera el servidor con un UUID propio. `sha256` es el hash
  (hex minúscula de 64) de los bytes del PDF guardado; `generated_at` lo fija el servidor.
  Tamaño de 1 byte a 52 428 800 (50 MB). `generated_by` es quien aprobó.

Permisos: aeris_app solo SELECT e INSERT (ni UPDATE ni DELETE ni TRUNCATE); aeris_auth nada. RLS
ENABLE + FORCE con tenant_isolation y REVOKE ALL FROM PUBLIC, como en 0005, 0009 y 0010. Sin
trigger set_updated_at: sin UPDATE, `updated_at` queda igual a `created_at` (regla 7.1).

Revision ID: 0011
Revises: 0010
"""

from alembic import op

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None

TENANT_OF_ROW = "tenant_id = (SELECT app_tenant_id())"
HEX64 = "'^[0-9a-f]{64}$'"


def _approved_by() -> None:
    op.execute("ALTER TABLE work_order ADD COLUMN approved_by uuid")
    op.execute(
        "ALTER TABLE work_order ADD CONSTRAINT work_order_approved_by_fk "
        "FOREIGN KEY (tenant_id, approved_by) REFERENCES app_user (tenant_id, id) "
        "ON DELETE RESTRICT"
    )
    op.execute("GRANT UPDATE (approved_by) ON work_order TO aeris_app")


def _table() -> None:
    op.execute(f"""
    CREATE TABLE wo_report (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenant (id) ON DELETE RESTRICT,
        work_order_id uuid NOT NULL,
        kind text NOT NULL,
        storage_key text NOT NULL,
        sha256 text NOT NULL,
        size_bytes integer NOT NULL,
        generated_at timestamptz NOT NULL,
        generated_by uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT wo_report_work_order_fk FOREIGN KEY (tenant_id, work_order_id)
            REFERENCES work_order (tenant_id, id) ON DELETE RESTRICT,
        CONSTRAINT wo_report_generated_by_fk FOREIGN KEY (tenant_id, generated_by)
            REFERENCES app_user (tenant_id, id) ON DELETE RESTRICT,
        CONSTRAINT wo_report_tenant_work_order_kind_key UNIQUE (tenant_id, work_order_id, kind),
        CONSTRAINT wo_report_storage_key_key UNIQUE (storage_key),
        CONSTRAINT wo_report_kind_valid CHECK (kind = 'final'),
        CONSTRAINT wo_report_storage_key_valid CHECK (
            char_length(storage_key) <= 300
            AND starts_with(storage_key, tenant_id::text || '/')),
        CONSTRAINT wo_report_sha256_format CHECK (sha256 ~ {HEX64}),
        CONSTRAINT wo_report_size_range CHECK (size_bytes BETWEEN 1 AND 52428800)
    )""")
    # El UNIQUE (tenant_id, work_order_id, kind) cubre la búsqueda del informe de una OT.


def _grants_and_rls() -> None:
    op.execute("REVOKE ALL ON wo_report FROM PUBLIC")
    op.execute("GRANT SELECT, INSERT ON wo_report TO aeris_app")
    op.execute("ALTER TABLE wo_report ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE wo_report FORCE ROW LEVEL SECURITY")
    op.execute(
        "CREATE POLICY tenant_isolation ON wo_report FOR ALL TO aeris_app, aeris_owner "
        f"USING ({TENANT_OF_ROW}) WITH CHECK ({TENANT_OF_ROW})"
    )


def upgrade() -> None:
    _approved_by()
    _table()
    _grants_and_rls()


def downgrade() -> None:
    op.execute("DROP TABLE wo_report")
    op.execute("ALTER TABLE work_order DROP CONSTRAINT work_order_approved_by_fk")
    op.execute("ALTER TABLE work_order DROP COLUMN approved_by")  # quita también su GRANT
