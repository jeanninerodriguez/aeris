"""Llamadas a las funciones de autenticación de la BD (migración 0002).

Cada llamada abre su PROPIA sesión/transacción y hace commit antes de volver. Es deliberado:
una función SECURITY DEFINER corre en la transacción del llamante, así que si el fallo de login
o la sesión se escribieran en la transacción de la petición, un rollback posterior los borraría.
Estas funciones no reciben ni fijan `app.tenant_id` (la empresa aún no se conoce o viene de la
fila que devuelve la propia BD).
"""

import uuid
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session, sessionmaker


@dataclass(frozen=True)
class LoginCandidate:
    id: uuid.UUID
    tenant_id: uuid.UUID
    password_hash: str
    active: bool


@dataclass(frozen=True)
class FailureResult:
    failed_count: int
    locked_until: datetime | None


@dataclass(frozen=True)
class ResolvedSession:
    user_id: uuid.UUID
    tenant_id: uuid.UUID
    roles: tuple[str, ...]
    active: bool
    name: str
    language: str


Factory = sessionmaker[Session]

INVALID_SESSION_EXPIRY_SQLSTATE = "22023"  # create_session: expires_at fuera de (now, now + 24 h]


class InvalidSessionExpiryError(Exception):
    """La BD rechazó el expires_at calculado por la API (fallo del servidor, no del usuario)."""


def login_lookup(factory: Factory, email: str) -> LoginCandidate | None:
    with factory() as s:
        row = s.execute(text("SELECT * FROM login_lookup(:e)"), {"e": email}).first()
    if row is None or row.password_hash is None:
        return None
    return LoginCandidate(row.id, row.tenant_id, row.password_hash, row.active)


def record_login_failure(
    factory: Factory, user_id: uuid.UUID, tenant_id: uuid.UUID
) -> FailureResult | None:
    with factory() as s:
        row = s.execute(
            text("SELECT * FROM record_login_failure(:u, :t)"), {"u": user_id, "t": tenant_id}
        ).first()
        s.commit()
    return None if row is None else FailureResult(row.new_failed_count, row.new_locked_until)


def reset_login_counter(factory: Factory, user_id: uuid.UUID, tenant_id: uuid.UUID) -> None:
    with factory() as s:
        s.execute(text("SELECT reset_login_counter(:u, :t)"), {"u": user_id, "t": tenant_id})
        s.commit()


def create_session(
    factory: Factory,
    tenant_id: uuid.UUID,
    user_id: uuid.UUID,
    token_hash: str,
    expires_at: datetime,
) -> uuid.UUID | None:
    with factory() as s:
        try:
            session_id = s.execute(
                text("SELECT create_session(:t, :u, :h, :x)"),
                {"t": tenant_id, "u": user_id, "h": token_hash, "x": expires_at},
            ).scalar_one()
        except DBAPIError as exc:
            if getattr(exc.orig, "sqlstate", None) == INVALID_SESSION_EXPIRY_SQLSTATE:
                raise InvalidSessionExpiryError from None
            raise
        s.commit()
    return None if session_id is None else uuid.UUID(str(session_id))


def resolve_session(factory: Factory, token_hash: str) -> ResolvedSession | None:
    with factory() as s:
        row = s.execute(text("SELECT * FROM resolve_session(:h)"), {"h": token_hash}).first()
    if row is None:
        return None
    return ResolvedSession(
        row.user_id, row.tenant_id, tuple(row.roles), row.active, row.name, row.language
    )


def revoke_session(factory: Factory, token_hash: str) -> bool:
    with factory() as s:
        revoked = s.execute(text("SELECT revoke_session(:h)"), {"h": token_hash}).scalar_one()
        s.commit()
    return bool(revoked)


def tenant_name(factory: Factory, tenant_id: uuid.UUID) -> str | None:
    """Nombre de la empresa, leído bajo RLS con el tenant de la sesión (None si no se puede)."""
    with factory() as s:
        s.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": str(tenant_id)})
        name = s.execute(
            text("SELECT name FROM tenant WHERE id = app_tenant_id()")
        ).scalar_one_or_none()
    return None if name is None else str(name)
