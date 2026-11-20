"""Decodificación y validación estructural del PNG de la firma (función pura, solo stdlib).

Comprueba la estructura del archivo (firma, tipos de bloque permitidos, CRC, IHDR, IDAT,
IEND) sin descomprimir los datos de imagen: no hay riesgo de bombas de descompresión. Cualquier
fallo es el mismo error `invalid_signature_image`, que la API traduce a 422 sin detallar qué
comprobación falló.

Límites conocidos: no se valida la longitud de los datos de cada tipo de bloque ni el orden o la
presencia de PLTE respecto al tipo de color (se aceptan PLTE con color type 2, PLTE después de
IDAT y color type 3 sin PLTE), porque no se descomprime ni se renderiza la imagen. El PDF (E6)
debe reencodear la firma con límites antes de incrustarla.
"""

import base64
import binascii
import struct
import zlib

from aeris.signatures.snapshot import MAX_PNG_BYTES, PNG_MAGIC, SignatureImageError

INVALID = "invalid_signature_image"
MAX_B64_CHARS = (MAX_PNG_BYTES + 2) // 3 * 4  # 273068 para 204800 bytes
MAX_DIMENSION = 4000
_IHDR_LENGTH = 13
_CHUNK_OVERHEAD = 12  # longitud (4) + tipo (4) + CRC (4)
# Lista cerrada de tipos de bloque (comparación exacta, sensible a mayúsculas); no se valida la
# longitud de los datos por tipo.
_ALLOWED_CHUNKS = frozenset(
    {b"IHDR", b"PLTE", b"IDAT", b"IEND", b"sRGB", b"gAMA", b"pHYs", b"cHRM"}
)
_VALID_DEPTHS = {
    0: {1, 2, 4, 8, 16},
    2: {8, 16},
    3: {1, 2, 4, 8},
    4: {8, 16},
    6: {8, 16},
}


def _fail() -> SignatureImageError:
    return SignatureImageError(INVALID)


def _check_ihdr(data: bytes) -> None:
    width, height, depth, color, compression, filter_method, interlace = struct.unpack(
        ">IIBBBBB", data
    )
    if not (1 <= width <= MAX_DIMENSION and 1 <= height <= MAX_DIMENSION):
        raise _fail()
    if depth not in _VALID_DEPTHS.get(color, set()):
        raise _fail()
    if compression != 0 or filter_method != 0 or interlace not in (0, 1):
        raise _fail()


def _validate_structure(png: bytes) -> None:
    if not png.startswith(PNG_MAGIC):
        raise _fail()
    pos = len(PNG_MAGIC)
    end = len(png)
    first = True
    seen_idat = False
    while True:
        if end - pos < _CHUNK_OVERHEAD:
            raise _fail()  # truncado o sin IEND
        (length,) = struct.unpack_from(">I", png, pos)
        if length > end - pos - _CHUNK_OVERHEAD:
            raise _fail()  # la longitud declarada no cabe en lo que queda
        kind = png[pos + 4 : pos + 8]
        if kind not in _ALLOWED_CHUNKS:
            raise _fail()
        data_start = pos + 8
        data_end = data_start + length
        (crc,) = struct.unpack_from(">I", png, data_end)
        if zlib.crc32(png[pos + 4 : data_end]) & 0xFFFFFFFF != crc:
            raise _fail()
        if first:
            if kind != b"IHDR" or length != _IHDR_LENGTH:
                raise _fail()
            _check_ihdr(png[data_start:data_end])
            first = False
        elif kind == b"IHDR":
            raise _fail()
        elif kind == b"IDAT":
            seen_idat = True
        elif kind == b"IEND":
            if length != 0 or not seen_idat or data_end + 4 != end:
                raise _fail()
            return
        pos = data_end + 4


def decode_signature_image(b64: str) -> bytes:
    """Base64 estricto -> bytes de un PNG estructuralmente válido y de hasta 200 KiB."""
    if not isinstance(b64, str) or not b64 or len(b64) > MAX_B64_CHARS:
        raise _fail()  # el tope de longitud va antes de decodificar: no se reserva memoria de más
    try:
        png = base64.b64decode(b64, validate=True)
    except (binascii.Error, ValueError):
        raise _fail() from None
    if not png or len(png) > MAX_PNG_BYTES:
        raise _fail()
    _validate_structure(png)
    return png
