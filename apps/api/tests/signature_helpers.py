"""Constructor de PNG para los tests de la firma (solo struct + zlib; sin imágenes reales).

`make_png` devuelve un PNG estructuralmente válido: firma, IHDR, uno o más IDAT, IEND, con sus CRC.
Los datos del IDAT son un flujo zlib mínimo y no se corresponden con las dimensiones pedidas: el
validador de la API no descomprime. `chunk` y `assemble` sirven para fabricar PNG rotos.
"""

import base64
import struct
import zlib

PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def chunk(
    kind: bytes, data: bytes = b"", *, crc: int | None = None, length: int | None = None
) -> bytes:
    """Bloque PNG. `crc` y `length` permiten falsearlos."""
    real_crc = zlib.crc32(kind + data) & 0xFFFFFFFF
    return (
        struct.pack(">I", len(data) if length is None else length)
        + kind
        + data
        + struct.pack(">I", real_crc if crc is None else crc)
    )


def ihdr_data(
    width: int = 1,
    height: int = 1,
    bit_depth: int = 8,
    color_type: int = 2,
    compression: int = 0,
    filter_method: int = 0,
    interlace: int = 0,
) -> bytes:
    return struct.pack(
        ">IIBBBBB", width, height, bit_depth, color_type, compression, filter_method, interlace
    )


def assemble(*chunks: bytes, signature: bytes = PNG_SIGNATURE) -> bytes:
    return signature + b"".join(chunks)


def make_png(
    width: int = 1,
    height: int = 1,
    *,
    bit_depth: int = 8,
    color_type: int = 2,
    compression: int = 0,
    filter_method: int = 0,
    interlace: int = 0,
    idat_chunks: int = 1,
    pad_to: int | None = None,
) -> bytes:
    """PNG válido. `pad_to` rellena con un IDAT extra hasta el tamaño exacto en bytes.

    Varios IDAT consecutivos son válidos y IDAT está en la lista cerrada de bloques, así que el
    relleno no depende de ningún bloque auxiliar (tEXt, etc.).
    """
    idat_stream = zlib.compress(b"\x00\x00\x00\x00")
    idats = [chunk(b"IDAT", idat_stream) for _ in range(idat_chunks)]
    head = chunk(
        b"IHDR",
        ihdr_data(width, height, bit_depth, color_type, compression, filter_method, interlace),
    )
    tail = chunk(b"IEND")
    base = assemble(head, *idats, tail)
    if pad_to is None:
        return base
    missing = pad_to - len(base)
    if missing < 12:
        raise ValueError("pad_to demasiado pequeño")
    filler = chunk(b"IDAT", b"x" * (missing - 12))
    return assemble(head, *idats, filler, tail)


def to_b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")
