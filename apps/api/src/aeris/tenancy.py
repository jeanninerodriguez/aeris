"""Contexto de empresa (tenant) por petición.

El identificador de empresa sale SOLO del token de acceso verificado. Nunca se lee del cuerpo,
la query ni cabeceras arbitrarias. La emisión real de tokens llega en E1: hasta entonces el
verificador por defecto rechaza todo con 401 y los tests lo sustituyen (dependency_overrides).
"""

import uuid
from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, HTTPException, Request
from sqlalchemy import text
from sqlalchemy.orm import Session, sessionmaker

from aeris.db import get_session_factory


def _unauthorized() -> HTTPException:
    return HTTPException(status_code=401, detail="No autenticado.")


def verify_token_tenant(request: Request) -> str:
    """Verifica el token y devuelve el claim `tenant_id` (sin validar su formato).

    Punto de sustitución: en producción aún no hay emisión de tokens (E1), así que siempre
    responde 401. Los tests lo reemplazan con `app.dependency_overrides`.
    """
    raise _unauthorized()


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
