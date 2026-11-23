"""Instantánea canónica de la firma y sus hashes (funciones puras, sin BD ni FastAPI).

Los hashes se calculan siempre en el servidor sobre los mismos bytes UTF-8 del texto que se
guarda. Ninguna función de este módulo acepta un hash enviado por el cliente.
"""

import hashlib
import json
import uuid
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

from aeris.common.formatting import measurement_text

SNAPSHOT_VERSION = 1
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
MAX_PNG_BYTES = 204_800
SIGNER_FIELD_MAX = 120


class SignatureImageError(Exception):
    """La imagen de la firma no es válida. `code` es un código de error estable de la API."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


@dataclass(frozen=True)
class AnswerInput:
    item_code: str
    result: str
    observation: str | None


@dataclass(frozen=True)
class PhotoInput:
    photo_id: uuid.UUID
    sha256: str  # de los bytes guardados (ya sin EXIF)
    captured_at: datetime  # con zona horaria


@dataclass(frozen=True)
class SnapshotInput:
    work_order_id: uuid.UUID
    work_order_type: str
    equipment_ids: tuple[uuid.UUID, ...]  # ya en orden de `position`
    template_code: str | None  # None solo junto a template_version None (OT sin plantilla)
    template_version: int | None
    answers: tuple[AnswerInput, ...]
    measurements: Mapping[str, Decimal | None]
    signer_name: str
    signer_role: str
    technician_id: uuid.UUID
    signed_at: datetime  # con zona horaria; lo fija el servidor
    png_sha256: str
    photos: tuple[PhotoInput, ...] = ()  # el orden de entrada no importa: se ordena por id


def canonical_json(obj: Any) -> bytes:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode(
        "utf-8"
    )


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def png_sha256(png: bytes) -> str:
    return sha256_hex(png)


def snapshot_sha256(canonical: bytes) -> str:
    """Hash del texto UTF-8 que se guarda (`canonical_json(...).decode()`)."""
    return sha256_hex(canonical.decode("utf-8").encode("utf-8"))


def validate_png(data: bytes) -> None:
    if not data.startswith(PNG_MAGIC):
        raise SignatureImageError("invalid_signature_png")
    if len(data) > MAX_PNG_BYTES:
        raise SignatureImageError("signature_png_too_large")


def normalize_signer_field(value: str) -> str:
    """Recorta y exige entre 1 y 120 caracteres (misma regla que el CHECK de la BD)."""
    trimmed = value.strip()
    if not 1 <= len(trimmed) <= SIGNER_FIELD_MAX:
        raise ValueError(f"must be between 1 and {SIGNER_FIELD_MAX} characters")
    return trimmed


def _utc_iso(moment: datetime) -> str:
    if moment.tzinfo is None:
        raise ValueError("signed_at must be timezone-aware")
    return moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def build_snapshot(inp: SnapshotInput) -> dict[str, Any]:
    template: dict[str, Any] | None
    if inp.template_code is None and inp.template_version is None:
        if inp.answers or inp.measurements:
            raise ValueError("an order without template cannot have answers or measurements")
        template = None  # la clave "template" existe con valor null
    elif inp.template_code is None or inp.template_version is None:
        raise ValueError("template_code and template_version must be both set or both None")
    else:
        template = {"code": inp.template_code, "version": inp.template_version}
    answers = sorted(inp.answers, key=lambda a: a.item_code)
    return {
        "snapshot_version": SNAPSHOT_VERSION,
        "work_order": {
            "id": str(inp.work_order_id),
            "type": inp.work_order_type,
            "equipment_ids": [str(eid) for eid in inp.equipment_ids],
        },
        "template": template,
        "answers": [
            {"item_code": a.item_code, "result": a.result, "observation": a.observation}
            for a in answers
        ],
        "measurements": {k: measurement_text(v) for k, v in sorted(inp.measurements.items())},
        "signer": {"name": inp.signer_name, "role": inp.signer_role},
        "technician": {"user_id": str(inp.technician_id)},
        "signed_at": _utc_iso(inp.signed_at),
        "png_sha256": inp.png_sha256,
        "photos": [
            {
                "id": str(p.photo_id),
                "sha256": p.sha256,
                "captured_at": _utc_iso(p.captured_at),
            }
            for p in sorted(inp.photos, key=lambda p: str(p.photo_id))
        ],
    }
