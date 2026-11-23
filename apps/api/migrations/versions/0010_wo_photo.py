"""wo_photo: fotos de una OT (S6).

Fuente: Documento Maestro 12.6 (mínimo 3 fotos por OT; hora de captura como campo propio),
Definición del aplicativo (fotos con SHA-256 en la instantánea de la firma); CLAUDE.md regla 7.7.

Decisiones:
- La fila describe el objeto que la API guarda en el almacenamiento S3 (Garage en local): la
  clave `storage_key` empieza siempre por `{tenant_id}/` (CHECK) y es única; el contenido no está
  en la BD.
- `sha256` es el hash (hex minúscula de 64) de los bytes ya guardados, calculados por la API tras
  limpiar el EXIF; es el que entra en la instantánea de la firma. Una misma foto no puede subirse
  dos veces a la misma OT (UNIQUE tenant, OT, sha256): un reintento tras perder la respuesta no
  suma una foto de más para llegar al mínimo de 3.
- `captured_at` es la hora de captura que declara el dispositivo (`lastModified` del archivo) y
  `captured_at_source` dice de dónde sale: `device`, o `upload` si el dispositivo no la dio o era
  posterior a la hora del servidor (entonces `captured_at` = `created_at`). `created_at` es la
  hora de subida (`uploaded_at`) y la fija el servidor.
- `content_type` solo admite `image/jpeg`; tamaño de 1 byte a 524 288 (512 KB) y lados de 1 a
  4000 px. La API aplica además sus propios límites (lado mayor, número de fotos por OT).
- FK compuestas con tenant_id y ON DELETE RESTRICT hacia work_order y app_user (quien sube).

Permisos: aeris_app SELECT, INSERT y DELETE (borrar una foto antes de firmar, o con el bloque
`photos` abierto por una subsanación; lo decide la API y deja su fila en audit_log) y ningún
UPDATE: la fila no cambia nunca. aeris_auth nada. RLS ENABLE + FORCE con tenant_isolation y
REVOKE ALL FROM PUBLIC, como en 0005, 0008 y 0009. Sin trigger set_updated_at (sin UPDATE,
`updated_at` queda igual a `created_at`; columna presente por la regla 7.1).
Un trigger que impida borrar tras la firma queda en el backlog (hoy solo lo comprueba la API).

Revision ID: 0010
Revises: 0009
"""

from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None

TENANT_OF_ROW = "tenant_id = (SELECT app_tenant_id())"
HEX64 = "'^[0-9a-f]{64}$'"


def _table() -> None:
    op.execute(f"""
    CREATE TABLE wo_photo (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenant (id) ON DELETE RESTRICT,
        work_order_id uuid NOT NULL,
        storage_key text NOT NULL,
        sha256 text NOT NULL,
        size_bytes integer NOT NULL,
        width integer NOT NULL,
        height integer NOT NULL,
        content_type text NOT NULL,
        captured_at timestamptz NOT NULL,
        captured_at_source text NOT NULL,
        uploaded_by uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT wo_photo_work_order_fk FOREIGN KEY (tenant_id, work_order_id)
            REFERENCES work_order (tenant_id, id) ON DELETE RESTRICT,
        CONSTRAINT wo_photo_uploaded_by_fk FOREIGN KEY (tenant_id, uploaded_by)
            REFERENCES app_user (tenant_id, id) ON DELETE RESTRICT,
        CONSTRAINT wo_photo_storage_key_key UNIQUE (storage_key),
        CONSTRAINT wo_photo_tenant_work_order_sha256_key UNIQUE (tenant_id, work_order_id, sha256),
        CONSTRAINT wo_photo_storage_key_valid CHECK (
            char_length(storage_key) <= 300
            AND starts_with(storage_key, tenant_id::text || '/')),
        CONSTRAINT wo_photo_sha256_format CHECK (sha256 ~ {HEX64}),
        CONSTRAINT wo_photo_size_range CHECK (size_bytes BETWEEN 1 AND 524288),
        CONSTRAINT wo_photo_dimensions_range CHECK (
            width BETWEEN 1 AND 4000 AND height BETWEEN 1 AND 4000),
        CONSTRAINT wo_photo_content_type_jpeg CHECK (content_type = 'image/jpeg'),
        CONSTRAINT wo_photo_captured_at_source_valid CHECK (
            captured_at_source IN ('device', 'upload'))
    )""")
    op.execute(
        "CREATE INDEX wo_photo_work_order_idx ON wo_photo (tenant_id, work_order_id, captured_at)"
    )


def _grants_and_rls() -> None:
    op.execute("REVOKE ALL ON wo_photo FROM PUBLIC")
    op.execute("GRANT SELECT, INSERT, DELETE ON wo_photo TO aeris_app")
    op.execute("ALTER TABLE wo_photo ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE wo_photo FORCE ROW LEVEL SECURITY")
    op.execute(
        "CREATE POLICY tenant_isolation ON wo_photo FOR ALL TO aeris_app, aeris_owner "
        f"USING ({TENANT_OF_ROW}) WITH CHECK ({TENANT_OF_ROW})"
    )


def upgrade() -> None:
    _table()
    _grants_and_rls()


def downgrade() -> None:
    op.execute("DROP TABLE wo_photo")
