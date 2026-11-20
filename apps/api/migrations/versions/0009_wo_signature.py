"""wo_signature: firma de una OT, tabla de solo inserción (S7 paso 1).

Fuente: CLAUDE.md regla 7.8 (firma: instantánea en JSON canónico con el SHA-256 de cada foto;
`wo_signature` es de solo inserción); plan S7.

Decisiones:
- Una firma por OT (UNIQUE tenant_id, work_order_id). Relajable más adelante sin tocar datos.
- `snapshot` es `text`, NO `jsonb`: jsonb reordena claves y quita espacios, y el hash dejaría de
  poder reverificarse. Se guarda el JSON canónico tal cual lo construyó la API.
- Integridad calculada por la propia BD (PostgreSQL trae `sha256(bytea)`, sin extensión):
  `png_sha256` = SHA-256 de `signature_png`; `snapshot_sha256` = SHA-256 del snapshot en UTF-8.
  Así ni un fallo de la app ni un cliente pueden insertar un hash que no corresponda. Ambos en
  hexadecimal minúscula de 64 caracteres.
- El snapshot debe ser un objeto JSON válido cuyo `png_sha256` y `snapshot_version` coinciden con
  las columnas, y además `work_order.id` = work_order_id, `signer.name` = signer_name,
  `signer.role` = signer_role y `technician.user_id` = signed_by_user_id (texto). `signed_at` NO
  se comprueba en la BD: lo valida la API (formato ISO distinto de timestamptz). Los CHECK usan
  coalesce(..., false): un NULL (clave ausente, JSON que no es un objeto) no puede colarse como
  "cumple".
- `snapshot` de como máximo 1 048 576 bytes UTF-8 (octet_length; 1 MiB).
- `signature_png`: de 1 byte a 204 800 (200 KB) y con la cabecera PNG de 8 bytes. No valida que el
  PNG sea decodificable: eso lo hace la API.
- `signer_name` y `signer_role`: sin espacios, tabuladores ni saltos de línea en los extremos y
  de 1 a 120 caracteres. La API aplica el mismo recorte antes de insertar.
- `signed_at timestamptz NOT NULL` SIN default: lo fija el servidor en Python y es el mismo
  instante que entra en el snapshot; un default de BD sería otro instante y descuadraría el hash.
- `snapshot_version = 1` (CHECK): una versión nueva del formato exigirá migración.
- FK compuestas con tenant_id y ON DELETE RESTRICT hacia work_order y app_user (quien firma por
  el cliente en el dispositivo: el técnico). La OT firmada y su técnico no se pueden borrar.

Permisos: aeris_app solo SELECT e INSERT (ni UPDATE, ni siquiera por columna; ni DELETE ni
TRUNCATE); aeris_auth nada. RLS ENABLE + FORCE con tenant_isolation y REVOKE ALL FROM PUBLIC como
en 0005 y 0008. Sin trigger set_updated_at: sin UPDATE, `updated_at` queda igual a `created_at`
(columna presente por la regla 7.1).

Revision ID: 0009
Revises: 0008
"""

from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None

TENANT_OF_ROW = "tenant_id = (SELECT app_tenant_id())"
TRIM_CHARS = r"E' \t\r\n'"
HEX64 = "'^[0-9a-f]{64}$'"


def _table() -> None:
    op.execute(f"""
    CREATE TABLE wo_signature (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenant (id) ON DELETE RESTRICT,
        work_order_id uuid NOT NULL,
        signer_name text NOT NULL,
        signer_role text NOT NULL,
        signed_at timestamptz NOT NULL,
        signed_by_user_id uuid NOT NULL,
        signature_png bytea NOT NULL,
        png_sha256 text NOT NULL,
        snapshot text NOT NULL,
        snapshot_sha256 text NOT NULL,
        snapshot_version integer NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT wo_signature_work_order_fk FOREIGN KEY (tenant_id, work_order_id)
            REFERENCES work_order (tenant_id, id) ON DELETE RESTRICT,
        CONSTRAINT wo_signature_signed_by_fk FOREIGN KEY (tenant_id, signed_by_user_id)
            REFERENCES app_user (tenant_id, id) ON DELETE RESTRICT,
        CONSTRAINT wo_signature_tenant_work_order_key UNIQUE (tenant_id, work_order_id),
        CONSTRAINT wo_signature_signer_name_valid CHECK (
            char_length(signer_name) BETWEEN 1 AND 120
            AND signer_name = btrim(signer_name, {TRIM_CHARS})),
        CONSTRAINT wo_signature_signer_role_valid CHECK (
            char_length(signer_role) BETWEEN 1 AND 120
            AND signer_role = btrim(signer_role, {TRIM_CHARS})),
        CONSTRAINT wo_signature_png_size CHECK (octet_length(signature_png) BETWEEN 1 AND 204800),
        CONSTRAINT wo_signature_png_header CHECK (
            substring(signature_png FROM 1 FOR 8) = decode('89504e470d0a1a0a', 'hex')),
        CONSTRAINT wo_signature_png_sha256_format CHECK (png_sha256 ~ {HEX64}),
        CONSTRAINT wo_signature_png_sha256_matches CHECK (
            png_sha256 = encode(sha256(signature_png), 'hex')),
        CONSTRAINT wo_signature_snapshot_sha256_format CHECK (snapshot_sha256 ~ {HEX64}),
        CONSTRAINT wo_signature_snapshot_sha256_matches CHECK (
            snapshot_sha256 = encode(sha256(convert_to(snapshot, 'UTF8')), 'hex')),
        CONSTRAINT wo_signature_snapshot_is_object CHECK (
            jsonb_typeof(snapshot::jsonb) = 'object'),
        CONSTRAINT wo_signature_snapshot_png_hash CHECK (
            coalesce((snapshot::jsonb ->> 'png_sha256') = png_sha256, false)),
        CONSTRAINT wo_signature_snapshot_version_is_1 CHECK (snapshot_version = 1),
        CONSTRAINT wo_signature_snapshot_version_matches CHECK (
            coalesce((snapshot::jsonb -> 'snapshot_version') = to_jsonb(snapshot_version), false)),
        CONSTRAINT wo_signature_snapshot_work_order_id_matches CHECK (
            coalesce((snapshot::jsonb #>> '{{work_order,id}}') = work_order_id::text, false)),
        CONSTRAINT wo_signature_snapshot_signer_name_matches CHECK (
            coalesce((snapshot::jsonb #>> '{{signer,name}}') = signer_name, false)),
        CONSTRAINT wo_signature_snapshot_signer_role_matches CHECK (
            coalesce((snapshot::jsonb #>> '{{signer,role}}') = signer_role, false)),
        CONSTRAINT wo_signature_snapshot_technician_matches CHECK (
            coalesce((snapshot::jsonb #>> '{{technician,user_id}}') = signed_by_user_id::text,
                     false)),
        CONSTRAINT wo_signature_snapshot_size CHECK (octet_length(snapshot) <= 1048576)
    )""")
    # El UNIQUE (tenant_id, work_order_id) cubre la búsqueda de la firma de una OT. Sin trigger
    # de updated_at: la tabla no admite UPDATE.


def _grants_and_rls() -> None:
    op.execute("REVOKE ALL ON wo_signature FROM PUBLIC")
    op.execute("GRANT SELECT, INSERT ON wo_signature TO aeris_app")
    op.execute("ALTER TABLE wo_signature ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE wo_signature FORCE ROW LEVEL SECURITY")
    op.execute(
        "CREATE POLICY tenant_isolation ON wo_signature FOR ALL TO aeris_app, aeris_owner "
        f"USING ({TENANT_OF_ROW}) WITH CHECK ({TENANT_OF_ROW})"
    )


def upgrade() -> None:
    _table()
    _grants_and_rls()


def downgrade() -> None:
    op.execute("DROP TABLE wo_signature")
