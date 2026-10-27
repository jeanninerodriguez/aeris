"""Configuración por variables de entorno (nunca secretos en el código)."""

from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import URL

# apps/api/src/aeris/config.py -> raíz del repositorio
_ROOT_ENV = Path(__file__).resolve().parents[4] / ".env"


class Settings(BaseSettings):
    """Valores leídos del entorno y, en local, del .env de la raíz (ignorado por git)."""

    model_config = SettingsConfigDict(env_file=_ROOT_ENV, env_file_encoding="utf-8", extra="ignore")

    log_level: str = "INFO"

    # Mismas variables que usa infra/docker-compose.yml.
    postgres_user: str = "aeris_dev"
    postgres_password: SecretStr = SecretStr("")
    postgres_db: str = "aeris"
    postgres_host: str = "127.0.0.1"
    postgres_port: int = 5432
    db_connect_timeout_s: int = 3

    @property
    def database_url(self) -> URL:
        return URL.create(
            "postgresql+psycopg",
            username=self.postgres_user,
            password=self.postgres_password.get_secret_value(),
            host=self.postgres_host,
            port=self.postgres_port,
            database=self.postgres_db,
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
