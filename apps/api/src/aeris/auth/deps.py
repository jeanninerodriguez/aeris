"""Dependencias de autenticación: usuario actual (sesión en BD), CSRF, reloj y guardas por rol.

Roles y `active` se leen de la BD en cada petición (resolve_session); la cookie solo lleva el
token opaco. La empresa sale de esa fila, nunca de la petición.
"""

import logging
import secrets
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Annotated

from fastapi import Depends, Request
from starlette.concurrency import run_in_threadpool

from aeris.auth import store
from aeris.auth.session import hash_token
from aeris.config import Settings, get_settings
from aeris.db import get_session_factory
from aeris.errors import ApiError
from aeris.logging import tenant_id_var

logger = logging.getLogger("aeris.auth")

SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})
VALID_ROLES = frozenset({"admin", "manager", "technician"})

Clock = Callable[[], datetime]


def _utc_now() -> datetime:
    return datetime.now(UTC)


def get_clock() -> Clock:
    """Reloj inyectable (los tests lo sustituyen con dependency_overrides)."""
    return _utc_now


@dataclass(frozen=True)
class CurrentUser:
    user_id: uuid.UUID
    tenant_id: uuid.UUID
    roles: tuple[str, ...]
    name: str
    language: str
    token_hash: str


def csrf_ok(request: Request, settings: Settings) -> bool:
    """Doble envío: la cabecera debe coincidir con la cookie (comparación en tiempo constante)."""
    cookie = request.cookies.get(settings.csrf_cookie_name, "")
    header = request.headers.get(settings.csrf_header_name, "")
    if not cookie or not header:
        return False
    return secrets.compare_digest(cookie.encode(), header.encode())


async def get_current_user(
    request: Request,
    factory: Annotated[store.Factory, Depends(get_session_factory)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> CurrentUser:
    """Usuario de la sesión. 401 si no hay sesión válida; 403 `csrf_failed` si falla el CSRF."""
    token = request.cookies.get(settings.session_cookie_name)
    if not token:
        raise ApiError(401, "unauthorized")
    token_hash = hash_token(token)
    resolved = await run_in_threadpool(store.resolve_session, factory, token_hash)
    if resolved is None or not resolved.active:
        raise ApiError(401, "unauthorized")
    # Para los logs de esta petición (se hace aquí, en la tarea de la petición, no en un hilo).
    tenant_id_var.set(str(resolved.tenant_id))
    if request.method not in SAFE_METHODS and not csrf_ok(request, settings):
        logger.warning(
            "csrf_failed", extra={"event": "csrf_failed", "user_id": str(resolved.user_id)}
        )
        raise ApiError(403, "csrf_failed")
    return CurrentUser(
        resolved.user_id,
        resolved.tenant_id,
        resolved.roles,
        resolved.name,
        resolved.language,
        token_hash,
    )


def require_roles(*allowed: str) -> Callable[[CurrentUser], CurrentUser]:
    """Guarda por rol en el servidor: 403 `forbidden` si no tiene ninguno de `allowed`."""
    unknown = set(allowed) - VALID_ROLES
    if not allowed or unknown:
        raise ValueError(f"Roles no válidos: {sorted(unknown) or 'ninguno'}")

    def dependency(user: Annotated[CurrentUser, Depends(get_current_user)]) -> CurrentUser:
        if not set(user.roles) & set(allowed):
            raise ApiError(403, "forbidden")
        return user

    return dependency
