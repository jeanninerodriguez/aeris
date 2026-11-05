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

    # Credencial de arranque del contenedor (infra/docker-compose.yml). Es superusuario: SOLO la
    # usa scripts/provision_roles.py para crear los roles. La API y Alembic nunca la usan.
    postgres_user: str = "aeris_dev"
    postgres_password: SecretStr = SecretStr("")
    postgres_db: str = "aeris"
    postgres_host: str = "127.0.0.1"
    postgres_port: int = 5432
    db_connect_timeout_s: int = 3
    # Límite total de la comprobación de BD de GET /health, resolución del nombre incluida (psycopg
    # connect_timeout no la cubre). Variable de entorno: HEALTH_DB_TIMEOUT_S.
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
