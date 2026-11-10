"""Token de sesión opaco y cálculo de su caducidad."""

import hashlib
import secrets
from datetime import UTC, datetime, time, timedelta
from zoneinfo import ZoneInfo

TOKEN_BYTES = 32

# Valores por defecto de la regla del ADR 0004; la API los recibe de Settings.
DEFAULT_TZ = ZoneInfo("Europe/Madrid")
DEFAULT_HOUR = 23
DEFAULT_MINUTE = 59


def new_token() -> str:
    """32 bytes aleatorios en base64 url-safe (43 caracteres). Solo viaja en la cookie."""
    return secrets.token_urlsafe(TOKEN_BYTES)


def new_csrf_token() -> str:
    return secrets.token_urlsafe(TOKEN_BYTES)


def hash_token(token: str) -> str:
    """SHA-256 en hexadecimal minúsculas: lo único que se guarda en BD."""
    return hashlib.sha256(token.encode()).hexdigest()


def session_expiry(
    now: datetime,
    tz: ZoneInfo = DEFAULT_TZ,
    hour: int = DEFAULT_HOUR,
    minute: int = DEFAULT_MINUTE,
) -> datetime:
    """Siguiente 23:59 (hora local) posterior a `now`, devuelto en UTC.

    Si hoy ya son las 23:59 o más, el 23:59 del día siguiente. Se construye con fecha y hora
    locales (no sumando 24 h), así que los días de cambio de hora siguen cerrando a las 23:59.
    """
    if now.tzinfo is None:
        raise ValueError("now debe llevar zona horaria")
    local = now.astimezone(tz)
    candidate = datetime.combine(local.date(), time(hour, minute), tzinfo=tz)
    if candidate <= local:
        candidate = datetime.combine(
            local.date() + timedelta(days=1), time(hour, minute), tzinfo=tz
        )
    return candidate.astimezone(UTC)
