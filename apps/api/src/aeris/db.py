"""Motor de base de datos de la API.

Conecta como `aeris_app` (sin superusuario, sin BYPASSRLS, no propietario): RLS se aplica siempre.
El `SET LOCAL app.tenant_id` por transacción, desde el token, lo hace `aeris.tenancy`.
"""

from functools import lru_cache

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker

from aeris.config import get_settings


@lru_cache
def get_engine() -> Engine:
    settings = get_settings()
    return create_engine(
        settings.database_url,
        pool_pre_ping=True,
        hide_parameters=True,  # un error de BD nunca vuelca valores (email, hash) a los logs
        connect_args={"connect_timeout": settings.db_connect_timeout_s},
    )


@lru_cache
def get_session_factory() -> sessionmaker[Session]:
    """Fábrica de sesiones sobre el motor de `aeris_app`. Sin autocommit: el commit es explícito."""
    return sessionmaker(bind=get_engine(), autoflush=False, expire_on_commit=False)
