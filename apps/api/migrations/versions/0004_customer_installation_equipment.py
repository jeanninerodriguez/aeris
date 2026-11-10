"""customer, installation y equipment (versión mínima V0 para poder crear una OT).

Fuente: docs/db/er.md 2.4, 2.5 y 2.7; decisiones P13, P14 y P15 (propuestas, no cerradas).

Fuera de V0 (llegan en capas posteriores, con migraciones nuevas):
- equipment.circuit_id y la tabla refrigerant_circuit (gases, carga, tCO2eq, libro de gas).
- equipment.qr_token, qr_short_code y qr_label_location (etiquetas QR).
- equipment.warranty_until (formato por decidir) y equipment_warning.
- La tabla report_recipient (destinatarios del informe).
- UNIQUE (tenant_id, id, installation_id) en equipment (lo necesitará wo_equipment).
- Permiso UPDATE de aeris_app (edición) y cualquier borrado: en V0 la API solo lee e inserta.
  Cuando se conceda UPDATE habrá que revisar qué columnas y si hace falta borrado lógico.

Convenciones copiadas de 0001: FKs con ON DELETE RESTRICT explícito, FKs compuestas
(tenant_id, x_id) hacia UNIQUE (tenant_id, id), RLS ENABLE + FORCE con la política
tenant_isolation para aeris_app y aeris_owner (USING y WITH CHECK con app_tenant_id()),
REVOKE ALL FROM PUBLIC y trigger set_updated_at. aeris_auth no recibe ningún permiso.

Datos personales: customer.tax_id es el NIF de un particular cuando type = 'individual'. La unicidad
se protege con la restricción customer_tenant_tax_id_key; la API debe mapear el error por el nombre
de la restricción y nunca devolver ni registrar el texto del error de PostgreSQL (incluye el valor).
Las columnas con datos personales llevan COMMENT ON COLUMN que empieza por 'PII'.

Longitudes máximas (CHECK char_length): decisión por defecto, solo contra abusos; se pueden subir
con una migración nueva.

Revision ID: 0004
Revises: 0003
"""

from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

TABLES = ("customer", "installation", "equipment")
TENANT_OF_ROW = "tenant_id = (SELECT app_tenant_id())"

PII_COMMENTS = {
    "customer": {
        "name": "razon social o nombre del cliente; si es un particular es un dato personal",
        "tax_id": "NIF o CIF; si es un particular es un dato personal y no debe salir en errores",
        "contact_name": "persona de contacto",
        "contact_phone": "telefono de contacto",
        "contact_email": "email de contacto",
    },
    "installation": {
        "address_line": "direccion de la instalacion; puede ser el domicilio de un particular",
        "postal_code": "codigo postal; puede ser el de un particular",
        "city": "localidad; puede ser la de un particular",
        "contact_name": "persona de contacto en la instalacion",
        "contact_phone": "telefono de contacto en la instalacion",
        "access_notes": "notas de acceso; texto libre que puede incluir datos personales",
    },
}


def _tables() -> None:
    op.execute("""
    CREATE TABLE customer (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenant (id) ON DELETE RESTRICT,
        type text NOT NULL,
        name text NOT NULL,
        tax_id text,
        contact_name text,
        contact_phone text,
        contact_email text,
        report_language text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT customer_type_valid CHECK (type IN ('company', 'individual')),
        CONSTRAINT customer_report_language_valid CHECK (report_language IN ('es', 'en')),
        CONSTRAINT customer_name_valid CHECK (btrim(name) <> '' AND char_length(name) <= 200),
        CONSTRAINT customer_tax_id_valid CHECK (
            tax_id IS NULL OR (btrim(tax_id) <> '' AND char_length(tax_id) <= 32)),
        CONSTRAINT customer_tax_id_required_for_company CHECK (
            type <> 'company' OR tax_id IS NOT NULL),
        CONSTRAINT customer_contact_name_len CHECK (char_length(contact_name) <= 200),
        CONSTRAINT customer_contact_phone_len CHECK (char_length(contact_phone) <= 30),
        CONSTRAINT customer_contact_email_len CHECK (char_length(contact_email) <= 254),
        CONSTRAINT customer_tenant_id_id_key UNIQUE (tenant_id, id),
        CONSTRAINT customer_tenant_tax_id_key UNIQUE (tenant_id, tax_id)
    )""")
    op.execute("CREATE INDEX customer_tenant_name_idx ON customer (tenant_id, name)")

    op.execute("""
    CREATE TABLE installation (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenant (id) ON DELETE RESTRICT,
        customer_id uuid NOT NULL,
        name text NOT NULL,
        address_line text NOT NULL,
        postal_code text,
        city text,
        province text,
        building_use text NOT NULL,
        contact_name text,
        contact_phone text,
        access_notes text,
        contract_text text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT installation_customer_fk FOREIGN KEY (tenant_id, customer_id)
            REFERENCES customer (tenant_id, id) ON DELETE RESTRICT,
        CONSTRAINT installation_building_use_valid CHECK (
            building_use IN ('residential', 'commercial', 'industrial', 'other')),
        CONSTRAINT installation_name_valid CHECK (btrim(name) <> '' AND char_length(name) <= 200),
        CONSTRAINT installation_address_line_valid CHECK (
            btrim(address_line) <> '' AND char_length(address_line) <= 300),
        CONSTRAINT installation_postal_code_len CHECK (char_length(postal_code) <= 12),
        CONSTRAINT installation_city_len CHECK (char_length(city) <= 100),
        CONSTRAINT installation_province_len CHECK (char_length(province) <= 100),
        CONSTRAINT installation_contact_name_len CHECK (char_length(contact_name) <= 200),
        CONSTRAINT installation_contact_phone_len CHECK (char_length(contact_phone) <= 30),
        CONSTRAINT installation_access_notes_len CHECK (char_length(access_notes) <= 2000),
        CONSTRAINT installation_contract_text_len CHECK (char_length(contract_text) <= 5000),
        CONSTRAINT installation_tenant_id_id_key UNIQUE (tenant_id, id)
    )""")
    op.execute(
        "CREATE INDEX installation_tenant_customer_idx ON installation (tenant_id, customer_id)"
    )

    op.execute("""
    CREATE TABLE equipment (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenant (id) ON DELETE RESTRICT,
        installation_id uuid NOT NULL,
        typology text NOT NULL,
        brand text,
        model text,
        serial_number text,
        location text,
        periodicity_months integer NOT NULL DEFAULT 6,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT equipment_installation_fk FOREIGN KEY (tenant_id, installation_id)
            REFERENCES installation (tenant_id, id) ON DELETE RESTRICT,
        CONSTRAINT equipment_typology_valid CHECK (typology IN (
            'wall_split', 'cassette', 'ducted', 'multisplit_vrv', 'fancoil',
            'chiller', 'ahu', 'rooftop', 'other')),
        CONSTRAINT equipment_periodicity_months_positive CHECK (periodicity_months > 0),
        CONSTRAINT equipment_brand_len CHECK (char_length(brand) <= 100),
        CONSTRAINT equipment_model_len CHECK (char_length(model) <= 100),
        CONSTRAINT equipment_serial_number_len CHECK (char_length(serial_number) <= 100),
        CONSTRAINT equipment_location_len CHECK (char_length(location) <= 200)
    )""")
    op.execute(
        "CREATE INDEX equipment_tenant_installation_idx ON equipment (tenant_id, installation_id)"
    )

    for table in TABLES:
        op.execute(
            f"CREATE TRIGGER {table}_set_updated_at BEFORE UPDATE ON {table} "
            "FOR EACH ROW EXECUTE FUNCTION set_updated_at()"
        )


def _comments() -> None:
    for table, columns in PII_COMMENTS.items():
        for column, text in columns.items():
            op.execute(f"COMMENT ON COLUMN {table}.{column} IS 'PII - {text}'")


def _grants_and_rls() -> None:
    for table in TABLES:
        op.execute(f"REVOKE ALL ON {table} FROM PUBLIC")
        # V0: solo lectura e inserción; sin UPDATE ni DELETE para la API.
        op.execute(f"GRANT SELECT, INSERT ON {table} TO aeris_app")
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(
            f"CREATE POLICY tenant_isolation ON {table} FOR ALL TO aeris_app, aeris_owner "
            f"USING ({TENANT_OF_ROW}) WITH CHECK ({TENANT_OF_ROW})"
        )


def upgrade() -> None:
    _tables()
    _comments()
    _grants_and_rls()


def downgrade() -> None:
    for table in reversed(TABLES):
        op.execute(f"DROP TABLE {table}")
