"""Caducidad de sesión: siguiente 23:59 Europe/Madrid, en UTC (función pura, reloj fijo)."""

from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from aeris.auth.session import session_expiry

MADRID = ZoneInfo("Europe/Madrid")


def utc(*args: int) -> datetime:
    return datetime(*args, tzinfo=UTC)


@pytest.mark.parametrize(
    ("now", "expected"),
    [
        # Verano (CEST, UTC+2): 23:59 local = 21:59 UTC.
        (utc(2026, 6, 10, 12, 0), utc(2026, 6, 10, 21, 59)),
        # Ya pasadas las 23:59 locales (00:30 del 11): el 23:59 del día siguiente.
        (utc(2026, 6, 10, 22, 30), utc(2026, 6, 11, 21, 59)),
        # Justo en las 23:59 locales: ya ha pasado, va al día siguiente.
        (utc(2026, 6, 10, 21, 59), utc(2026, 6, 11, 21, 59)),
        (utc(2026, 6, 10, 21, 58), utc(2026, 6, 10, 21, 59)),
        # Invierno (CET, UTC+1): 23:59 local = 22:59 UTC.
        (utc(2026, 1, 15, 10, 0), utc(2026, 1, 15, 22, 59)),
        # Cambio de hora de marzo (domingo 29/03/2026, 02:00 -> 03:00).
        (utc(2026, 3, 28, 12, 0), utc(2026, 3, 28, 22, 59)),  # sábado, CET
        (utc(2026, 3, 28, 23, 30), utc(2026, 3, 29, 21, 59)),  # 00:30 del domingo, CET
        (utc(2026, 3, 29, 0, 30), utc(2026, 3, 29, 21, 59)),  # 01:30 CET, antes del salto
        (utc(2026, 3, 29, 1, 30), utc(2026, 3, 29, 21, 59)),  # 03:30 CEST, tras el salto
        (utc(2026, 3, 29, 22, 30), utc(2026, 3, 30, 21, 59)),  # 00:30 del lunes
        # Cambio de hora de octubre (domingo 25/10/2026, 03:00 -> 02:00).
        (utc(2026, 10, 24, 12, 0), utc(2026, 10, 24, 21, 59)),  # sábado, CEST
        (utc(2026, 10, 24, 22, 30), utc(2026, 10, 25, 22, 59)),  # 00:30 del domingo, CEST
        (utc(2026, 10, 25, 0, 30), utc(2026, 10, 25, 22, 59)),  # 02:30 CEST (1.ª pasada)
        (utc(2026, 10, 25, 1, 30), utc(2026, 10, 25, 22, 59)),  # 02:30 CET (2.ª pasada)
        (utc(2026, 10, 25, 22, 30), utc(2026, 10, 25, 22, 59)),  # 23:30 CET, aún no son las 23:59
    ],
)
def test_expiry_is_next_2359_madrid_in_utc(now: datetime, expected: datetime) -> None:
    result = session_expiry(now)
    assert result == expected
    assert result.tzinfo is not None
    assert result.utcoffset() == timedelta(0)
    local = result.astimezone(MADRID)
    assert (local.hour, local.minute, local.second) == (23, 59, 0)
    assert result > now


def test_expiry_rejects_naive_datetimes() -> None:
    with pytest.raises(ValueError, match="zona horaria"):
        session_expiry(datetime(2026, 6, 10, 12, 0))


def test_expiry_accepts_aware_datetimes_in_other_zones() -> None:
    now = datetime(2026, 6, 10, 14, 0, tzinfo=MADRID)  # = 12:00 UTC
    assert session_expiry(now) == utc(2026, 6, 10, 21, 59)


def test_expiry_hour_and_zone_are_parameters() -> None:
    result = session_expiry(utc(2026, 1, 15, 10, 0), tz=ZoneInfo("UTC"), hour=5, minute=0)
    assert result == utc(2026, 1, 16, 5, 0)
