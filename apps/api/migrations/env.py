"""Entorno de Alembic: se conecta siempre como rol de migraciones, nunca como superusuario."""

from alembic import context
from sqlalchemy import URL, create_engine

from aeris.config import get_settings
from aeris.models import Base

config = context.config
target_metadata = Base.metadata


def _url() -> URL:
    # Los tests inyectan la URL del contenedor; en uso normal sale de la configuración.
    injected = config.attributes.get("database_url")
    if isinstance(injected, URL):
        return injected
    return get_settings().migrations_database_url


def run_migrations_online() -> None:
    engine = create_engine(_url())
    with engine.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()
    engine.dispose()


if context.is_offline_mode():
    raise RuntimeError("El modo offline no está soportado: la migración exige comprobar roles.")
run_migrations_online()
