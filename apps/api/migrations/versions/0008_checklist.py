"""wo_checklist y wo_checklist_answer (checklist de una OT preventiva; S5).

Fuente: Definición del aplicativo, sección 11 (plantillas como datos); plan S5.

Decisiones:
- La plantilla NO se guarda en la base de datos: vive como archivo versionado en
  apps/api/seeds/checklists. La OT guarda solo su código y versión (`template_code`,
  `template_version`) para que una versión nueva no altere los partes cerrados. La BD no valida
  que `item_code` exista en la plantilla: eso lo hace la API contra el archivo.
- wo_checklist: una fila por OT (UNIQUE tenant_id, work_order_id). Lleva las tres mediciones de la
  inspección: temperatura de inyección y de retorno (°C, numeric(6,2), pueden ser negativas) y
  velocidad del aire (m/s). Todas anulables: se rellenan al guardar.
- Rangos de las mediciones (CHECK): temperaturas entre -100 y 100 °C; velocidad entre 0 y 100 m/s.
  NO son rangos de alerta (esos llegan en E5): solo cortan valores imposibles y evitan el
  desbordamiento de numeric(6,2). BETWEEN rechaza también NaN, que numeric admitiría.
- wo_checklist_answer: una fila por (OT, ítem). `result` es ok / incident / na. Una incidencia
  exige observación con texto: el CHECK lo impone en la BD (observación nula, vacía o solo con
  espacios, tabuladores o saltos de línea no vale). Sin gravedad (decisión de S5).
- Ambas cuelgan de work_order por FK compuesta (tenant_id, work_order_id) ON DELETE RESTRICT.
  work_order_id no se actualiza nunca, así que una respuesta no cambia de OT ni de empresa.

Permisos de aeris_app (mínimos): SELECT e INSERT; UPDATE solo en las columnas que cambia el
guardado (wo_checklist: las tres mediciones, nunca template_code ni template_version una vez creada
la fila; wo_checklist_answer: result y observation). Sin DELETE: una respuesta se corrige, no se
borra. aeris_auth no recibe nada. Convenciones de 0005: RLS ENABLE + FORCE con la política
tenant_isolation, REVOKE ALL FROM PUBLIC y set_updated_at.

Longitudes máximas (CHECK char_length): observation 2000 (como reason en 0005); códigos 1 a 100.

Revision ID: 0008
Revises: 0007
"""

from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None

TABLES = ("wo_checklist", "wo_checklist_answer")
TENANT_OF_ROW = "tenant_id = (SELECT app_tenant_id())"
UPDATABLE_COLUMNS = {
    "wo_checklist": "supply_air_temp_c, return_air_temp_c, air_speed_ms",
    "wo_checklist_answer": "result, observation",
}


def _tables() -> None:
    op.execute("""
    CREATE TABLE wo_checklist (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenant (id) ON DELETE RESTRICT,
        work_order_id uuid NOT NULL,
        template_code text NOT NULL,
        template_version integer NOT NULL,
        supply_air_temp_c numeric(6, 2),
        return_air_temp_c numeric(6, 2),
        air_speed_ms numeric(6, 2),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT wo_checklist_work_order_fk FOREIGN KEY (tenant_id, work_order_id)
            REFERENCES work_order (tenant_id, id) ON DELETE RESTRICT,
        CONSTRAINT wo_checklist_template_code_len CHECK (
            char_length(template_code) BETWEEN 1 AND 100),
        CONSTRAINT wo_checklist_template_version_positive CHECK (template_version > 0),
        CONSTRAINT wo_checklist_supply_air_temp_range CHECK (
            supply_air_temp_c BETWEEN -100 AND 100),
        CONSTRAINT wo_checklist_return_air_temp_range CHECK (
            return_air_temp_c BETWEEN -100 AND 100),
        CONSTRAINT wo_checklist_air_speed_range CHECK (air_speed_ms BETWEEN 0 AND 100),
        CONSTRAINT wo_checklist_tenant_work_order_key UNIQUE (tenant_id, work_order_id)
    )""")

    op.execute("""
    CREATE TABLE wo_checklist_answer (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenant (id) ON DELETE RESTRICT,
        work_order_id uuid NOT NULL,
        item_code text NOT NULL,
        result text NOT NULL,
        observation text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT wo_checklist_answer_work_order_fk FOREIGN KEY (tenant_id, work_order_id)
            REFERENCES work_order (tenant_id, id) ON DELETE RESTRICT,
        CONSTRAINT wo_checklist_answer_item_code_len CHECK (
            char_length(item_code) BETWEEN 1 AND 100),
        CONSTRAINT wo_checklist_answer_result_valid CHECK (result IN ('ok', 'incident', 'na')),
        CONSTRAINT wo_checklist_answer_observation_len CHECK (char_length(observation) <= 2000),
        CONSTRAINT wo_checklist_answer_incident_needs_observation CHECK (
            result <> 'incident'
            OR char_length(btrim(coalesce(observation, ''), E' \\t\\r\\n')) > 0),
        CONSTRAINT wo_checklist_answer_tenant_work_order_item_key
            UNIQUE (tenant_id, work_order_id, item_code)
    )""")
    # El UNIQUE (tenant_id, work_order_id, item_code) ya cubre las búsquedas por OT: sin índice
    # adicional.

    for table in TABLES:
        op.execute(
            f"CREATE TRIGGER {table}_set_updated_at BEFORE UPDATE ON {table} "
            "FOR EACH ROW EXECUTE FUNCTION set_updated_at()"
        )


def _grants_and_rls() -> None:
    for table in TABLES:
        op.execute(f"REVOKE ALL ON {table} FROM PUBLIC")
        op.execute(f"GRANT SELECT, INSERT ON {table} TO aeris_app")
        op.execute(f"GRANT UPDATE ({UPDATABLE_COLUMNS[table]}) ON {table} TO aeris_app")
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(
            f"CREATE POLICY tenant_isolation ON {table} FOR ALL TO aeris_app, aeris_owner "
            f"USING ({TENANT_OF_ROW}) WITH CHECK ({TENANT_OF_ROW})"
        )


def upgrade() -> None:
    _tables()
    _grants_and_rls()


def downgrade() -> None:
    for table in reversed(TABLES):
        op.execute(f"DROP TABLE {table}")
