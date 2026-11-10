"""Contexto de empresa (tenant) por petición.

El identificador de empresa sale SOLO de la sesión (cookie opaca resuelta en BD con
resolve_session, ver aeris.auth.deps). Nunca se lee del cuerpo, la query ni cabeceras.
"""

import uuid
from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session, sessionmaker

from aeris.auth.deps import CurrentUser, get_current_user
from aeris.db import get_session_factory


def _unauthorized() -> HTTPException:
    return HTTPException(status_code=401, detail="No autenticado.")


async def verify_token_tenant(user: Annotated[CurrentUser, Depends(get_current_user)]) -> str:
    """Empresa de la sesión actual (401 si no hay sesión válida).

    Es el punto de sustitución de los tests de aislamiento (dependency_overrides).
    """
    return str(user.tenant_id)


def get_tenant_id(claim: Annotated[str, Depends(verify_token_tenant)]) -> str:
    """Devuelve el tenant_id del token como UUID canónico; 401 si no es un UUID válido."""
    try:
        return str(uuid.UUID(claim))
    except (ValueError, AttributeError, TypeError):
        raise _unauthorized() from None


def get_tenant_session(
    tenant_id: Annotated[str, Depends(get_tenant_id)],
    factory: Annotated[sessionmaker[Session], Depends(get_session_factory)],
) -> Iterator[Session]:
    """Sesión de BD ligada a la empresa del token, dentro de una transacción.

    Ejecuta `set_config('app.tenant_id', :t, true)` (equivale a SET LOCAL, con parámetro enlazado)
    al abrir la transacción. POLÍTICA DE COMMIT: el commit es explícito en el endpoint o servicio.
    Si no hubo commit (o hubo excepción), la dependencia hace rollback y siempre cierra la sesión.
    Tras un commit, la transacción siguiente de la misma sesión NO tiene tenant (fail-closed):
    haz todo el trabajo de la petición antes del commit.
    """
    session = factory()
    try:
        session.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": tenant_id})
        yield session
    finally:
        try:
            session.rollback()
        finally:
            session.close()


# Alias para los endpoints: `def listar(session: TenantSession) -> ...`.
TenantSession = Annotated[Session, Depends(get_tenant_session)]
