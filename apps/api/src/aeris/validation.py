"""Tipos Pydantic de texto saneado, con las mismas longitudes máximas que la BD (migración 0004).

Los mensajes de error nunca incluyen el valor recibido (los datos pueden ser personales).
"""

import uuid
from collections.abc import Callable
from typing import Annotated

from pydantic import (
    AfterValidator,
    StringConstraints,
    ValidationError,
    ValidatorFunctionWrapHandler,
    WrapValidator,
)


def _no_nul(value: str) -> str:
    # PostgreSQL no admite NUL en text ni surrogates sueltos (no son UTF-8 válido): sin esta
    # comprobación sería un 500. Mismo mensaje para ambos y sin eco del valor.
    if "\x00" in value:
        raise ValueError("caracter no permitido")
    try:
        value.encode("utf-8")
    except UnicodeEncodeError:
        raise ValueError("caracter no permitido") from None
    return value


def _required(max_length: int) -> Callable[[str], str]:
    def check(value: str) -> str:
        if len(value) > max_length:
            raise ValueError("demasiado largo")
        return _no_nul(value)

    return check


def _optional(max_length: int, *, tax_id: bool = False) -> Callable[[str | None], str | None]:
    def check(value: str | None) -> str | None:
        if value is None:
            return None
        # NIF: mayúsculas y sin ningún espacio. Resto: solo se recortan los extremos.
        value = "".join(value.split()).upper() if tax_id else value.strip()
        if not value:
            return None
        if len(value) > max_length:
            raise ValueError("demasiado largo")
        return _no_nul(value)

    return check


_STRIP = StringConstraints(strip_whitespace=True, min_length=1)

# Obligatorios: recortados, de 1 a N caracteres.
Required200 = Annotated[str, _STRIP, AfterValidator(_required(200))]
Required300 = Annotated[str, _STRIP, AfterValidator(_required(300))]
Required2000 = Annotated[str, _STRIP, AfterValidator(_required(2000))]

# Opcionales: recortados; si quedan vacíos pasan a None.
Optional12 = Annotated[str | None, AfterValidator(_optional(12))]
Optional30 = Annotated[str | None, AfterValidator(_optional(30))]
Optional100 = Annotated[str | None, AfterValidator(_optional(100))]
Optional200 = Annotated[str | None, AfterValidator(_optional(200))]
Optional254 = Annotated[str | None, AfterValidator(_optional(254))]
Optional2000 = Annotated[str | None, AfterValidator(_optional(2000))]
Optional5000 = Annotated[str | None, AfterValidator(_optional(5000))]
TaxId = Annotated[str | None, AfterValidator(_optional(32, tax_id=True))]

# Texto de búsqueda de clientes (listados de clientes y de OT): recortado ANTES de contar, de 2 a
# 100 caracteres.
CustomerSearch = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=2, max_length=100),
    AfterValidator(_no_nul),
]


def _quiet_uuid(value: object, handler: ValidatorFunctionWrapHandler) -> uuid.UUID:
    # El mensaje de Pydantic para un UUID no válido cita caracteres de la entrada.
    try:
        result: uuid.UUID = handler(value)
    except ValidationError:
        raise ValueError("identificador no valido") from None
    return result


# UUID de un filtro: mismo formato que uuid.UUID, con mensaje de error fijo.
FilterUUID = Annotated[uuid.UUID, WrapValidator(_quiet_uuid)]
