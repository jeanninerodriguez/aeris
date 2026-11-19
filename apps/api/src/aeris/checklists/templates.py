"""Plantillas de checklist como datos versionados (CLAUDE.md regla 11; Definición, sección 11).

Cada plantilla es un archivo `<code>.v<version>.json` en el directorio de semillas
(`apps/api/seeds/checklists/`). El archivo se valida con los modelos de este módulo al leerlo. Una
OT guarda el código y la versión con los que se ejecutó, de modo que un cambio posterior (versión
nueva = archivo nuevo) no altera los partes ya cerrados: los archivos publicados no se editan.

Directorio de semillas: variable de entorno `CHECKLIST_SEEDS_DIR` (ver `Settings`). Por defecto es
la ruta relativa `seeds/checklists`, que se resuelve desde el directorio de trabajo: `apps/api` en
local y `/app` en la imagen (el Dockerfile copia `seeds/` ahí).
"""

import itertools
import json
import re
from functools import cache
from pathlib import Path
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from aeris.config import get_settings
from aeris.models import Equipment, WoEquipment, WorkOrder

# Tipos de respuesta admitidos en esta fase. `numero` y `texto` (Definición, sección 11) no tienen
# ítems todavía: se añadirán cuando una plantilla los necesite.
ResponseType = Literal["ok_incidencia", "ok_incidencia_na"]

_CODE = re.compile(r"[a-z][a-z0-9_]*")

# Plantilla vigente por tipo de OT. Hoy la ÚNICA plantilla que existe es split_preventivo v1 (OT
# preventiva). Para otros tipos no hay plantilla: se añadirá cuando el técnico experto las revise.
_CURRENT: dict[str, tuple[str, int]] = {"preventive": ("split_preventivo", 1)}


# Tipologías de equipo para las que existe plantilla: split de pared y cassette. El técnico experto
# validó el cassette el 19/11/2026 con los mismos 9 puntos de la plantilla. `ducted` queda fuera:
# puede ser de agua y no tener unidad exterior; su plantilla propia está pendiente de E5.
SUPPORTED_TYPOLOGIES = frozenset({"wall_split", "cassette"})


class TemplateNotFoundError(LookupError):
    """No existe la plantilla pedida."""


NonEmptyText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)


class Label(_Strict):
    """Texto visible en los dos idiomas (lo que ve el técnico)."""

    es: NonEmptyText
    en: NonEmptyText


class TemplateItem(_Strict):
    code: Annotated[str, StringConstraints(pattern=f"^{_CODE.pattern}$", max_length=100)]
    label: Label
    response_type: ResponseType
    required: bool
    order: Annotated[int, Field(gt=0)]


class ChecklistTemplate(_Strict):
    code: Annotated[str, StringConstraints(pattern=f"^{_CODE.pattern}$", max_length=100)]
    version: Annotated[int, Field(gt=0)]
    items: Annotated[list[TemplateItem], Field(min_length=1)]

    @model_validator(mode="after")
    def _unique_codes_and_strict_order(self) -> Self:
        codes = [i.code for i in self.items]
        if len(set(codes)) != len(codes):
            raise ValueError("códigos de ítem repetidos")
        orders = [i.order for i in self.items]
        if any(a >= b for a, b in itertools.pairwise(orders)):
            raise ValueError("el orden de los ítems debe ser estrictamente creciente")
        return self


def seeds_dir() -> Path:
    return Path(get_settings().checklist_seeds_dir)


def clear_cache() -> None:
    """Vacía la caché de lectura (tests)."""
    _load.cache_clear()


@cache
def _load(code: str, version: int, directory: Path) -> ChecklistTemplate:
    path = directory / f"{code}.v{version}.json"
    try:
        raw = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        raise TemplateNotFoundError(f"{code} v{version}") from None
    try:
        template = ChecklistTemplate.model_validate(json.loads(raw))
    except ValueError as exc:  # JSON roto o ValidationError (subclase de ValueError)
        raise ValueError(f"plantilla inválida: {path.name}: {exc}") from exc
    if (template.code, template.version) != (code, version):
        raise ValueError(f"plantilla inválida: {path.name}: la cabecera no coincide con el nombre")
    return template


def load_template(code: str, version: int, *, directory: Path | None = None) -> ChecklistTemplate:
    """Plantilla (code, version), validada y en caché. Lanza TemplateNotFoundError si no existe."""
    # El código llega a un nombre de archivo: solo snake_case, nunca rutas.
    if not _CODE.fullmatch(code) or len(code) > 100 or version < 1:
        raise TemplateNotFoundError(f"{code} v{version}")
    return _load(code, version, (directory or seeds_dir()).resolve())


def current_template(work_order_type: str) -> ChecklistTemplate:
    """Plantilla vigente de un tipo de OT con checklist (hoy solo `preventive`).

    Pendiente de E5:
    - Plantillas de otros tipos de OT y de equipo: `corrective`, `installation` y los equipos que
      no son split de pared ni cassette (p. ej. `ducted`) hoy lanzan TemplateNotFoundError.
    - Checklist por equipo: en V0 hay uno por OT (UNIQUE tenant_id, work_order_id).
    """
    try:
        code, version = _CURRENT[work_order_type]
    except KeyError:
        raise TemplateNotFoundError(f"sin plantilla para el tipo {work_order_type}") from None
    return load_template(code, version)


def template_for_work_order(session: Session, work_order: WorkOrder) -> ChecklistTemplate:
    """Plantilla vigente que corresponde a una OT, o TemplateNotFoundError si no tiene checklist.

    ÚNICA regla de plantilla (decisión de la fundadora): split_preventivo v1 se aplica solo si
    la OT tiene `has_checklist`, es preventiva y TODOS sus equipos (al menos uno) son de una
    tipología de `SUPPORTED_TYPOLOGIES` (split de pared o cassette). En cualquier otro caso no hay
    checklist (la API responde 404 `checklist_not_found`). La usan GET y PUT del checklist y el
    envío (T6, `missing_for_submit`).
    Si la OT ya tiene fila en `wo_checklist`, la versión que se lee es la guardada, no esta.

    Pendiente de E5: plantillas de otros tipos de OT y de otras tipologías de equipo, y checklist
    por equipo (en V0 hay uno por OT).
    """
    if not work_order.has_checklist or work_order.type != "preventive":
        raise TemplateNotFoundError("la OT no lleva checklist")
    typologies = set(
        session.scalars(
            select(Equipment.typology)
            .join(WoEquipment, WoEquipment.equipment_id == Equipment.id)
            .where(WoEquipment.work_order_id == work_order.id)
        )
    )
    if not typologies or not typologies <= SUPPORTED_TYPOLOGIES:
        raise TemplateNotFoundError("equipos sin plantilla")
    return current_template(work_order.type)
