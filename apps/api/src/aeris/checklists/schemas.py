"""Esquemas de la API del checklist de la OT (entrada y salida)."""

from decimal import Decimal
from typing import Annotated, Literal, Self

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

from aeris.checklists.templates import ResponseType

MAX_ANSWERS = 50
Result = Literal["ok", "incident", "na"]


def _max_two_decimals(value: float | None) -> float | None:
    # En el contrato la medición es `number`; la BD la guarda en numeric(6,2). Más de 2 decimales
    # se rechaza (422), nunca se redondea en silencio. `repr` da el decimal más corto que
    # identifica al float (12.34 -> "12.34"; 1e-30 -> "1e-30"), sin ruido binario.
    if value is not None:
        exponent = Decimal(repr(value)).as_tuple().exponent
        if not isinstance(exponent, int) or exponent < -2:
            raise ValueError("máximo 2 decimales")
    return value


def _empty_to_none(value: str | None) -> str | None:
    # PostgreSQL no admite NUL en text: sin esta comprobación sería un 500.
    if value is not None and "\x00" in value:
        raise ValueError("caracter no permitido")
    return value or None


# Mediciones: `number` en el contrato; mismos topes que los CHECK de 0008.
TemperatureC = Annotated[
    float | None,
    Field(ge=-100, le=100, allow_inf_nan=False),
    AfterValidator(_max_two_decimals),
]
AirSpeedMs = Annotated[
    float | None,
    Field(ge=0, le=100, allow_inf_nan=False),
    AfterValidator(_max_two_decimals),
]

Observation = Annotated[
    Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)] | None,
    AfterValidator(_empty_to_none),
]


class AnswerIn(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    item_code: Annotated[str, Field(min_length=1, max_length=100)]
    result: Result
    observation: Observation = None

    @model_validator(mode="after")
    def _incident_needs_observation(self) -> Self:
        if self.result == "incident" and self.observation is None:
            raise ValueError("una incidencia exige observación")
        return self


class ChecklistSave(BaseModel):
    """Guardado parcial: se asigna lo enviado y lo demás queda igual.

    Una medición ausente no se toca; presente se asigna; `null` la borra.
    """

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    answers: Annotated[list[AnswerIn], Field(max_length=MAX_ANSWERS)] = []
    supply_air_temp_c: TemperatureC = None
    return_air_temp_c: TemperatureC = None
    air_speed_ms: AirSpeedMs = None

    @model_validator(mode="after")
    def _unique_item_codes(self) -> Self:
        codes = [a.item_code for a in self.answers]
        if len(set(codes)) != len(codes):
            raise ValueError("ítems repetidos")
        return self


class ItemLabel(BaseModel):
    es: str
    en: str


class ChecklistItemOut(BaseModel):
    code: str
    label: ItemLabel
    response_type: ResponseType
    required: bool
    result: Result | None
    observation: str | None


class ChecklistOut(BaseModel):
    template_code: str
    template_version: int
    items: list[ChecklistItemOut]
    supply_air_temp_c: float | None
    return_air_temp_c: float | None
    air_speed_ms: float | None
