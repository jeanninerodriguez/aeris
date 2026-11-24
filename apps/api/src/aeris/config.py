"""Configuración por variables de entorno (nunca secretos en el código)."""

from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import URL

# apps/api/src/aeris/config.py -> raíz del repositorio
_ROOT_ENV = Path(__file__).resolve().parents[4] / ".env"


class Settings(BaseSettings):
    """Valores leídos del entorno y, en local, del .env de la raíz (ignorado por git)."""

    model_config = SettingsConfigDict(env_file=_ROOT_ENV, env_file_encoding="utf-8", extra="ignore")

    log_level: str = "INFO"

    # Entorno de ejecución. Los scripts de datos de desarrollo exigen AERIS_ENV=local explícito.
    aeris_env: str = "production"

    # Solo para scripts/seed_dev.py (datos ficticios de local). Sin valor por defecto.
    seed_password_admin: SecretStr = SecretStr("")
    seed_password_manager: SecretStr = SecretStr("")
    seed_password_technician: SecretStr = SecretStr("")

    # Directorio de las plantillas de checklist (JSON versionados). Relativo al directorio de
    # trabajo: apps/api en local, /app en la imagen. Variable de entorno: CHECKLIST_SEEDS_DIR.
    checklist_seeds_dir: str = "seeds/checklists"

    # Carpeta de recursos del informe PDF (fuentes de marca en `fonts/`). Relativa al directorio de
    # trabajo, como las plantillas de checklist. Variable opcional: REPORT_ASSETS_DIR.
    report_assets_dir: str = "assets"

    # Almacenamiento de objetos compatible con S3 (fotos de las OT). Garage en local, el proveedor
    # en producción (regla 12): nada de esto va en el código. Si falta la URL o el bucket, la API
    # arranca igual y las rutas de fotos responden 503 storage_unavailable.
    s3_endpoint_url: str = ""
    s3_bucket: str = ""
    s3_region: str = "garage"
    s3_access_key_id: SecretStr = SecretStr("")
    s3_secret_access_key: SecretStr = SecretStr("")

    # Sesión y cookies (ADR 0004). Secure y HttpOnly (la de sesión) no son configurables.
    session_cookie_name: str = "aeris_session"
    csrf_cookie_name: str = "aeris_csrf"
    csrf_header_name: str = "X-CSRF-Token"
    cookie_domain: str | None = None
    cookie_path: str = "/"
    session_timezone: str = "Europe/Madrid"
    session_expiry_hour: int = Field(default=23, ge=0, le=23)
    session_expiry_minute: int = Field(default=59, ge=0, le=59)

    # Credencial de arranque del contenedor (infra/docker-compose.yml). Es superusuario: SOLO la
    # usa scripts/provision_roles.py para crear los roles. La API y Alembic nunca la usan.
    postgres_user: str = "aeris_dev"
    postgres_password: SecretStr = SecretStr("")
    postgres_db: str = "aeris"
    postgres_host: str = "127.0.0.1"
    postgres_port: int = 5432
    db_connect_timeout_s: int = 3
    # Límite total de la comprobación de BD de GET /api/v1/health, resolución del nombre incluida
    # (psycopg connect_timeout no la cubre). Variable de entorno: HEALTH_DB_TIMEOUT_S.
    health_db_timeout_s: float = Field(default=2.0, gt=0, le=10)

    # Rol de la API: sin superusuario ni BYPASSRLS, no es propietario de ninguna tabla.
    aeris_app_user: str = "aeris_app"
    aeris_app_password: SecretStr = SecretStr("")
    # Rol de migraciones (Alembic): propietario de las tablas, sin superusuario ni BYPASSRLS.
    aeris_owner_user: str = "aeris_owner"
    aeris_owner_password: SecretStr = SecretStr("")

    def _url(self, username: str, password: SecretStr) -> URL:
        return URL.create(
            "postgresql+psycopg",
            username=username,
            password=password.get_secret_value(),
            host=self.postgres_host,
            port=self.postgres_port,
            database=self.postgres_db,
        )

    @property
    def database_url(self) -> URL:
        """Conexión de la API (rol de aplicación)."""
        return self._url(self.aeris_app_user, self.aeris_app_password)

    @property
    def migrations_database_url(self) -> URL:
        """Conexión de Alembic (rol de migraciones)."""
        return self._url(self.aeris_owner_user, self.aeris_owner_password)

    @property
    def admin_database_url(self) -> URL:
        """Superusuario del contenedor: solo para provisionar roles."""
        return self._url(self.postgres_user, self.postgres_password)


@lru_cache
def get_settings() -> Settings:
    return Settings()
