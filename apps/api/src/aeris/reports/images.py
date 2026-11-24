"""Imágenes del informe PDF: se recodifican con Pillow antes de incrustarlas (M2, S8).

El validador de fotos (`evidence.image`) no descomprime y no garantiza que los datos se puedan
decodificar. Aquí cada foto y la firma se decodifican de verdad, con un tope de píxeles, y se
vuelven a escribir limpias (JPEG sin metadatos; PNG aplanado sobre blanco). Si una imagen no se
puede usar, la función devuelve None: el PDF pone «Imagen no disponible» en su hueco y queda un
aviso en el log con el id y un código estable, nunca bytes, nombres ni trazas de Pillow.

Códigos: `hash_mismatch`, `invalid_format`, `too_large`, `decode_error`.
"""

import hashlib
import hmac
import io
import logging
import uuid
import warnings

from PIL import Image, ImageFile

logger = logging.getLogger(__name__)

# Igual que el máximo del validador de fotos (lados de hasta 4000 px). Pillow avisa por encima de
# este valor y lanza error por encima del doble; aquí ambos casos cuentan como `too_large`.
MAX_IMAGE_PIXELS = 16_000_000
Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS

PDF_PHOTO_MAX_SIDE = 1600
PDF_PHOTO_QUALITY = 85

_JPEG_MAGIC = b"\xff\xd8"
_PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


class _UnavailableError(Exception):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


def _warn(image_id: uuid.UUID, code: str) -> None:
    # Sin exc_info ni texto de la excepción: Pillow puede citar rutas o contenido.
    logger.warning(
        "Imagen no disponible en el informe",
        extra={"event": "report.image_unavailable", "reason": code, "image_id": str(image_id)},
    )


def _strict_decoding() -> None:
    """Rechaza imágenes truncadas. WeasyPrint pone este global a True al importarse."""
    ImageFile.LOAD_TRUNCATED_IMAGES = False


def _open(data: bytes, image_format: str, other_magic: bytes) -> Image.Image:
    """Abre solo `image_format` y comprueba el tope de píxeles antes de decodificar."""
    _strict_decoding()
    if data.startswith(other_magic):
        raise _UnavailableError("invalid_format")
    with warnings.catch_warnings():
        warnings.simplefilter("error", Image.DecompressionBombWarning)
        try:
            image = Image.open(io.BytesIO(data), formats=[image_format])
        except (Image.DecompressionBombError, Image.DecompressionBombWarning):
            raise _UnavailableError("too_large") from None
        except Exception:  # entrada no fiable: cualquier fallo es «no se decodifica»
            raise _UnavailableError("decode_error") from None
    width, height = image.size
    if width * height > MAX_IMAGE_PIXELS:
        image.close()
        raise _UnavailableError("too_large")
    return image


def _load(image: Image.Image) -> None:
    _strict_decoding()
    with warnings.catch_warnings():
        warnings.simplefilter("error", Image.DecompressionBombWarning)
        try:
            image.load()  # fuerza la decodificación completa; falla si los datos están rotos
        except (Image.DecompressionBombError, Image.DecompressionBombWarning):
            raise _UnavailableError("too_large") from None
        except Exception:
            raise _UnavailableError("decode_error") from None


def _photo_bytes(data: bytes, expected_sha256: str) -> bytes:
    if not hmac.compare_digest(hashlib.sha256(data).hexdigest(), expected_sha256):
        raise _UnavailableError("hash_mismatch")
    image = _open(data, "JPEG", _PNG_MAGIC)
    try:
        _load(image)
        rgb = image.convert("RGB")
        rgb.thumbnail((PDF_PHOTO_MAX_SIDE, PDF_PHOTO_MAX_SIDE), Image.Resampling.LANCZOS)
        out = io.BytesIO()
        rgb.save(out, "JPEG", quality=PDF_PHOTO_QUALITY, optimize=True)  # sin exif ni comentarios
        return out.getvalue()
    finally:
        image.close()


def _signature_bytes(data: bytes) -> bytes:
    image = _open(data, "PNG", _JPEG_MAGIC)
    try:
        _load(image)
        rgba = image.convert("RGBA")
        flat = Image.new("RGB", rgba.size, (255, 255, 255))
        flat.paste(rgba, mask=rgba.getchannel("A"))
        out = io.BytesIO()
        flat.save(out, "PNG", optimize=True)
        return out.getvalue()
    finally:
        image.close()


def recode_photo(data: bytes, *, expected_sha256: str, image_id: uuid.UUID) -> bytes | None:
    """JPEG limpio de ≤1600 px para el PDF, o None (con aviso en el log) si no se puede usar.

    `expected_sha256` es el hash guardado en `wo_photo`: se comprueba antes de decodificar nada.
    """
    try:
        return _photo_bytes(data, expected_sha256)
    except _UnavailableError as exc:
        _warn(image_id, exc.code)
        return None


def recode_signature(data: bytes, *, image_id: uuid.UUID) -> bytes | None:
    """PNG limpio y sin transparencia para el PDF, o None (con aviso) si no se puede usar.

    El hash del PNG ya lo comprueba `verify_stored_signature` antes de llegar aquí.
    """
    try:
        return _signature_bytes(data)
    except _UnavailableError as exc:
        _warn(image_id, exc.code)
        return None
