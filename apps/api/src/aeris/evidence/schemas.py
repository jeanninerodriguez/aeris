"""Esquemas de la API de fotos de la OT (salida)."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class PhotoOut(BaseModel):
    """Descripción de una foto. Nunca incluye la clave del objeto ni quién la subió."""

    id: uuid.UUID
    captured_at: datetime = Field(description="Hora de captura (UTC); la de subida si no es fiable")
    captured_at_source: Literal["device", "upload"] = Field(
        description="device: hora del archivo del móvil; upload: se usó la hora de subida"
    )
    uploaded_at: datetime
    sha256: str = Field(description="SHA-256 de los bytes guardados (ya sin EXIF)")
    size_bytes: int
    width: int
    height: int


class PhotoLimitDetail(BaseModel):
    """Marcador para el OpenAPI de los errores de fotos (misma forma que ErrorResponse)."""

    code: str
    message: str
    request_id: str | None = None
    photos_count: int | None = None
    photos_required: int | None = None


class PhotosMissingResponse(BaseModel):
    error: PhotoLimitDetail
