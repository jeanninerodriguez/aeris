"""Motor de base de datos. Los roles de aplicación y RLS llegan en T05/T06."""

from functools import lru_cache

from sqlalchemy import Engine, create_engine

from aeris.config import get_settings


@lru_cache
def get_engine() -> Engine:
    settings = get_settings()
    return create_engine(
        settings.database_url,
        pool_pre_ping=True,
        connect_args={"connect_timeout": settings.db_connect_timeout_s},
    )
