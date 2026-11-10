"""POST /auth/login, POST /auth/logout y GET /auth/me."""

import logging
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, Field

from aeris.auth import passwords, store
from aeris.auth.deps import Clock, CurrentUser, get_clock, get_current_user
from aeris.auth.session import hash_token, new_csrf_token, new_token, session_expiry
from aeris.config import Settings, get_settings
from aeris.db import get_session_factory
from aeris.errors import ApiError, ErrorResponse
from aeris.logging import tenant_id_var

logger = logging.getLogger("aeris.auth")
router = APIRouter(prefix="/auth", tags=["auth"])

Role = Literal["admin", "manager", "technician"]
Factory = Annotated[store.Factory, Depends(get_session_factory)]
Config = Annotated[Settings, Depends(get_settings)]


class LoginRequest(BaseModel):
    email: str = Field(min_length=1, max_length=320)
    password: str = Field(min_length=1, max_length=1024)


class UserOut(BaseModel):
    id: UUID
    name: str
    language: Literal["es", "en"]


class TenantOut(BaseModel):
    id: UUID
    # None si el rol actual no puede leer la empresa bajo RLS.
    name: str | None


class MeResponse(BaseModel):
    user: UserOut
    tenant: TenantOut
    roles: list[Role]


def _me(factory: store.Factory, user: CurrentUser) -> MeResponse:
    return MeResponse(
        user=UserOut.model_validate(
            {"id": user.user_id, "name": user.name, "language": user.language}
        ),
        tenant=TenantOut(id=user.tenant_id, name=store.tenant_name(factory, user.tenant_id)),
        roles=list(user.roles),  # type: ignore[arg-type]
    )


def _set_cookies(response: Response, settings: Settings, token: str, expires: datetime) -> None:
    common = {
        "expires": expires,
        "path": settings.cookie_path,
        "domain": settings.cookie_domain,
        "secure": True,
        "samesite": "lax",
    }
    response.set_cookie(settings.session_cookie_name, token, httponly=True, **common)  # type: ignore[arg-type]
    # Legible por JS: el front la copia a la cabecera (doble envío).
    response.set_cookie(settings.csrf_cookie_name, new_csrf_token(), httponly=False, **common)  # type: ignore[arg-type]


def _clear_cookies(response: Response, settings: Settings) -> None:
    for name, http_only in (
        (settings.session_cookie_name, True),
        (settings.csrf_cookie_name, False),
    ):
        response.delete_cookie(
            name,
            path=settings.cookie_path,
            domain=settings.cookie_domain,
            secure=True,
            httponly=http_only,
            samesite="lax",
        )


@router.post(
    "/login",
    response_model=MeResponse,
    summary="Iniciar sesión",
    responses={401: {"model": ErrorResponse, "description": "invalid_credentials (siempre igual)"}},
)
def login(
    body: LoginRequest,
    response: Response,
    factory: Factory,
    settings: Config,
    clock: Annotated[Clock, Depends(get_clock)],
) -> MeResponse:
    """Crea una sesión nueva y envía las cookies de sesión y CSRF.

    Cualquier fallo (email inexistente, contraseña incorrecta, cuenta inactiva o bloqueada)
    devuelve el mismo 401 `invalid_credentials`. El bloqueo tras 5 fallos (15 min) lo aplica la BD.
    """
    candidate = store.login_lookup(factory, body.email)
    if candidate is None:
        # Misma carga de CPU que una cuenta real, y sin guardar el email en ningún sitio.
        passwords.verify_dummy(body.password)
        logger.info("login_failed", extra={"event": "login_failed", "reason": "unavailable"})
        raise ApiError(401, "invalid_credentials")

    tenant_id_var.set(str(candidate.tenant_id))
    if not passwords.verify_password(candidate.password_hash, body.password):
        # Transacción propia con commit: sobrevive a cualquier rollback posterior.
        result = store.record_login_failure(factory, candidate.id, candidate.tenant_id)
        logger.warning(
            "login_failed",
            extra={"event": "login_failed", "reason": "bad_password", "user_id": str(candidate.id)},
        )
        if result is not None and result.locked_until is not None:
            logger.warning(
                "login_locked", extra={"event": "login_locked", "user_id": str(candidate.id)}
            )
        raise ApiError(401, "invalid_credentials")

    store.reset_login_counter(factory, candidate.id, candidate.tenant_id)
    token = new_token()
    token_hash = hash_token(token)
    expires = session_expiry(
        clock(),
        ZoneInfo(settings.session_timezone),
        settings.session_expiry_hour,
        settings.session_expiry_minute,
    )
    try:
        session_id = store.create_session(
            factory, candidate.tenant_id, candidate.id, token_hash, expires
        )
    except store.InvalidSessionExpiryError:
        # Fallo del servidor (reloj o configuración): sin cookie, sin detalles.
        logger.error("session_expiry_invalid", extra={"event": "session_expiry_invalid"})
        raise ApiError(500, "session_expiry_invalid") from None
    if session_id is None:
        raise ApiError(401, "invalid_credentials")
    resolved = store.resolve_session(factory, token_hash)
    if resolved is None:
        raise ApiError(401, "invalid_credentials")

    _set_cookies(response, settings, token, expires)
    logger.info("login_ok", extra={"event": "login_ok", "user_id": str(candidate.id)})
    return _me(
        factory,
        CurrentUser(
            resolved.user_id,
            resolved.tenant_id,
            resolved.roles,
            resolved.name,
            resolved.language,
            token_hash,
        ),
    )


@router.post(
    "/logout",
    status_code=204,
    summary="Cerrar sesión",
    responses={
        401: {"model": ErrorResponse, "description": "unauthorized"},
        403: {"model": ErrorResponse, "description": "csrf_failed"},
    },
)
def logout(
    response: Response,
    user: Annotated[CurrentUser, Depends(get_current_user)],
    factory: Factory,
    settings: Config,
) -> None:
    """Revoca la sesión en la BD y borra las cookies. Exige la cabecera CSRF."""
    store.revoke_session(factory, user.token_hash)
    _clear_cookies(response, settings)
    logger.info("logout", extra={"event": "logout", "user_id": str(user.user_id)})


@router.get(
    "/me",
    response_model=MeResponse,
    summary="Usuario, empresa y roles de la sesión actual",
    responses={401: {"model": ErrorResponse, "description": "unauthorized"}},
)
def me(user: Annotated[CurrentUser, Depends(get_current_user)], factory: Factory) -> MeResponse:
    return _me(factory, user)
