"""Validación y limpieza del JPEG de una foto (función pura, solo stdlib).

Recorre la estructura del archivo sin descomprimir los datos de imagen (no hay riesgo de bombas de
descompresión): SOI, segmentos con lista cerrada de marcadores, un único SOF, uno o más SOS con sus
datos entrópicos y EOI como último byte. Devuelve los bytes limpios: se conservan JFIF (APP0), las
tablas (DQT, DHT, DRI), el SOF y los datos de los barridos, y se eliminan EXIF y GPS (APP1), ICC y
otros APPn y los comentarios. Cualquier fallo es el mismo error `invalid_photo_image`, que la API
traduce a 422 sin detallar qué comprobación falló.

Límites conocidos: no se valida la longitud interna de cada tipo de segmento (salvo SOF y SOS) ni
que los datos entrópicos se puedan decodificar, porque no se descomprime ni se renderiza. El PDF
(E6) debe reencodear las fotos antes de incrustarlas. La web ya recomprime en el móvil con un
canvas, que deja un JPEG sin EXIF: aquí se comprueba, no se confía.
"""

import struct
from dataclasses import dataclass

MAX_PHOTO_BYTES = 524_288  # 512 KB; el mismo tope que el CHECK de wo_photo
MAX_DIMENSION = 4000  # px por lado; el mismo tope que el CHECK de wo_photo
INVALID = "invalid_photo_image"

_SOI = b"\xff\xd8"
_EOI = b"\xff\xd9"
_SOS = 0xDA
# Barrido secuencial base (C0), extendido (C1) y progresivo (C2). Sin los modos sin pérdida,
# jerárquicos ni aritméticos.
_SOF = frozenset({0xC0, 0xC1, 0xC2})
_KEEP = frozenset({0xE0, 0xDB, 0xC4, 0xDD})  # APP0 (JFIF), DQT, DHT, DRI
_DROP = frozenset(range(0xE1, 0xF0)) | {0xFE}  # APP1..APP15 (EXIF, GPS, ICC...) y COM


class PhotoImageError(Exception):
    """La imagen no es válida. `code` es un código de error estable de la API."""

    def __init__(self, code: str = INVALID) -> None:
        super().__init__(code)
        self.code = code


@dataclass(frozen=True)
class SanitizedPhoto:
    data: bytes
    width: int
    height: int


def _fail() -> PhotoImageError:
    return PhotoImageError(INVALID)


def _frame_size(payload: bytes) -> tuple[int, int]:
    if len(payload) < 6:
        raise _fail()
    precision, height, width, components = struct.unpack(">BHHB", payload[:6])
    if precision != 8 or components not in (1, 3) or len(payload) != 6 + 3 * components:
        raise _fail()
    if not (1 <= width <= MAX_DIMENSION and 1 <= height <= MAX_DIMENSION):
        raise _fail()
    return width, height


def _check_scan_header(payload: bytes) -> None:
    if not payload or not 1 <= payload[0] <= 4 or len(payload) != 1 + 2 * payload[0] + 3:
        raise _fail()


def _scan_end(data: bytes, pos: int) -> int:
    """Posición del primer marcador real tras los datos entrópicos que empiezan en `pos`."""
    while True:
        index = data.find(b"\xff", pos)
        if index == -1 or index + 1 >= len(data):
            raise _fail()
        following = data[index + 1]
        if following == 0x00 or 0xD0 <= following <= 0xD7:  # byte relleno o reinicio
            pos = index + 2
            continue
        if following == 0xFF:  # bytes de relleno antes de un marcador: no los aceptamos
            raise _fail()
        return index


def sanitize_jpeg(data: bytes) -> SanitizedPhoto:
    """Valida el JPEG y devuelve sus bytes sin EXIF ni comentarios, con ancho y alto."""
    if not data or len(data) > MAX_PHOTO_BYTES or not data.startswith(_SOI):
        raise _fail()
    out = [_SOI]
    size: tuple[int, int] | None = None
    scans = 0
    pos = len(_SOI)
    while True:
        if pos + 2 > len(data) or data[pos] != 0xFF:
            raise _fail()
        marker = data[pos + 1]
        pos += 2
        if marker == 0xD9:  # EOI: debe ser el último byte (nada pegado detrás)
            if pos != len(data) or size is None or scans == 0:
                raise _fail()
            out.append(_EOI)
            break
        if marker not in _SOF and marker not in _KEEP and marker not in _DROP and marker != _SOS:
            raise _fail()  # SOI repetido, RST fuera de un barrido, TEM, reservados, otros SOF...
        if pos + 2 > len(data):
            raise _fail()
        (length,) = struct.unpack_from(">H", data, pos)
        if length < 2 or pos + length > len(data):
            raise _fail()
        payload = data[pos + 2 : pos + length]
        segment = data[pos - 2 : pos + length]
        pos += length
        if marker in _SOF:
            if size is not None or scans:
                raise _fail()
            size = _frame_size(payload)
            out.append(segment)
        elif marker == _SOS:
            if size is None:
                raise _fail()
            _check_scan_header(payload)
            scans += 1
            end = _scan_end(data, pos)
            out.append(segment)
            out.append(data[pos:end])
            pos = end
        elif marker in _KEEP:
            out.append(segment)
        # _DROP: no se copia
    if size is None:  # inalcanzable: el EOI exige un SOF previo
        raise _fail()
    return SanitizedPhoto(b"".join(out), size[0], size[1])
