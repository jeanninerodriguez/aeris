"""Esquemas de la API de la firma de la OT (entrada y salida)."""

from datetime import datetime
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, Field

from aeris.signatures.image import MAX_B64_CHARS
from aeris.signatures.snapshot import normalize_signer_field


def _signer_field(value: str) -> str:
    # PostgreSQL no admite NUL en text: sin esta comprobación sería un 500.
    if "\x00" in value:
        raise ValueError("caracter no permitido")
    try:
        value.encode("utf-8")  # un surrogate suelto no es codificable: sin esto sería un 500
    except UnicodeEncodeError:
        raise ValueError("caracter no permitido") from None
    return normalize_signer_field(value)


SignerField = Annotated[str, AfterValidator(_signer_field)]


class SignatureCreate(BaseModel):
    """Cuerpo del POST. Los hashes y la fecha los calcula siempre el servidor."""

    model_config = ConfigDict(extra="forbid")

    signer_name: SignerField = Field(description="Quien firma por el cliente (1-120 caracteres)")
    signer_role: SignerField = Field(description="Cargo o relación con el titular (1-120)")
    signature_png: str = Field(
        max_length=MAX_B64_CHARS,
        description="PNG de la firma en base64 estricto (hasta 200 KiB una vez decodificado)",
    )


class SignatureOut(BaseModel):
    """Resumen de la firma. Nunca incluye la imagen ni la instantánea."""

    signed_at: datetime
    signer_name: str
    signer_role: str
    snapshot_sha256: str
