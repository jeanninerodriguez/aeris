"""Formato de valores que debe ser idéntico en la instantánea de la firma y en la auditoría."""

from decimal import ROUND_HALF_UP, Decimal

_TWO_DECIMALS = Decimal("0.01")


def measurement_text(value: Decimal | None) -> str | None:
    """Medición como texto con 2 decimales (ROUND_HALF_UP); None se queda en None."""
    if value is None:
        return None
    return str(value.quantize(_TWO_DECIMALS, rounding=ROUND_HALF_UP))
