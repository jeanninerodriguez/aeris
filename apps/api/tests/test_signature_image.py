"""Decodificación y validación estructural del PNG de la firma (funciones puras)."""

import struct

import pytest

from aeris.signatures.image import decode_signature_image
from aeris.signatures.snapshot import SignatureImageError
from tests.signature_helpers import (
    PNG_SIGNATURE,
    assemble,
    chunk,
    ihdr_data,
    make_png,
    to_b64,
)

MAX_DECODED = 204_800
MAX_B64_CHARS = 273_068  # base64 de 204800 bytes


def assert_rejected(b64: str) -> None:
    with pytest.raises(SignatureImageError) as exc:
        decode_signature_image(b64)
    assert exc.value.code == "invalid_signature_image"


def assert_png_rejected(png: bytes) -> None:
    assert_rejected(to_b64(png))


IDAT = chunk(b"IDAT", b"\x78\x9c\x63\x00\x00\x00\x01\x00\x01")
IHDR = chunk(b"IHDR", ihdr_data())
IEND = chunk(b"IEND")


# --- Aceptados ------------------------------------------------------------------------------


def test_accepts_1x1_and_returns_the_bytes() -> None:
    png = make_png()
    assert decode_signature_image(to_b64(png)) == png


def test_accepts_4000x4000() -> None:
    png = make_png(4000, 4000)
    assert decode_signature_image(to_b64(png)) == png


def test_accepts_png_of_exactly_the_limit() -> None:
    png = make_png(pad_to=MAX_DECODED)
    assert len(png) == MAX_DECODED
    assert decode_signature_image(to_b64(png)) == png


def test_accepts_several_idat_and_interlace() -> None:
    png = make_png(idat_chunks=3, interlace=1)
    assert decode_signature_image(to_b64(png)) == png


@pytest.mark.parametrize(
    ("color_type", "depths"),
    [(0, (1, 2, 4, 8, 16)), (2, (8, 16)), (3, (1, 2, 4, 8)), (4, (8, 16)), (6, (8, 16))],
)
def test_accepts_every_valid_color_depth_combination(
    color_type: int, depths: tuple[int, ...]
) -> None:
    for depth in depths:
        png = make_png(bit_depth=depth, color_type=color_type)
        assert decode_signature_image(to_b64(png)) == png


def test_accepts_ancillary_chunks_between_ihdr_and_iend() -> None:
    png = assemble(
        IHDR,
        chunk(b"gAMA", struct.pack(">I", 45455)),
        IDAT,
        chunk(b"gAMA", struct.pack(">I", 100000)),
        IEND,
    )
    assert decode_signature_image(to_b64(png)) == png


# --- Lista cerrada de tipos de bloque -----------------------------------------------------------

ALLOWED_EXTRA = {
    "PLTE": chunk(b"PLTE", b"\x00\x00\x00\xff\xff\xff"),
    "sRGB": chunk(b"sRGB", b"\x00"),
    "gAMA": chunk(b"gAMA", struct.pack(">I", 45455)),
    "pHYs": chunk(b"pHYs", struct.pack(">IIB", 2835, 2835, 1)),
    "cHRM": chunk(
        b"cHRM", struct.pack(">8I", 31270, 32900, 64000, 33000, 30000, 60000, 15000, 6000)
    ),
}


@pytest.mark.parametrize("name", sorted(ALLOWED_EXTRA))
def test_accepts_each_allowed_auxiliary_chunk(name: str) -> None:
    extra = ALLOWED_EXTRA[name]
    palette_ihdr = chunk(b"IHDR", ihdr_data(color_type=3))
    png = assemble(palette_ihdr, extra, IDAT, IEND)
    assert decode_signature_image(to_b64(png)) == png


def test_accepts_all_allowed_chunks_together() -> None:
    e = ALLOWED_EXTRA
    png = assemble(
        chunk(b"IHDR", ihdr_data(color_type=3)),
        e["cHRM"],
        e["gAMA"],
        e["sRGB"],
        e["PLTE"],
        e["pHYs"],
        IDAT,
        IDAT,
        IEND,
    )
    assert decode_signature_image(to_b64(png)) == png


REJECTED_TYPES = [
    b"tEXt",
    b"zTXt",
    b"iTXt",
    b"eXIf",
    b"ABCD",  # crítico desconocido
    b"abcd",  # auxiliar desconocido
    b"tIME",  # auxiliar conocido, fuera de la lista
    b"iCCP",
    b"bKGD",
]


@pytest.mark.parametrize("kind", REJECTED_TYPES, ids=lambda k: k.decode())
@pytest.mark.parametrize("where", ["before_idat", "between_idat", "after_idat"])
def test_rejects_chunk_types_outside_the_closed_list(kind: bytes, where: str) -> None:
    extra = chunk(kind, b"k\x00v")  # CRC correcto: el rechazo es por el tipo
    parts = {
        "before_idat": (IHDR, extra, IDAT, IEND),
        "between_idat": (IHDR, IDAT, extra, IDAT, IEND),
        "after_idat": (IHDR, IDAT, extra, IEND),
    }[where]
    assert_png_rejected(assemble(*parts))


def test_size_limit_is_decided_by_size_not_by_chunk_type(monkeypatch: pytest.MonkeyPatch) -> None:
    """El PNG de 204801 bytes solo lleva IHDR/IDAT/IEND: lo único que lo rechaza es el tamaño."""
    import aeris.signatures.image as image

    over = make_png(pad_to=MAX_DECODED + 1)
    assert len(over) == MAX_DECODED + 1
    assert_png_rejected(over)
    monkeypatch.setattr(image, "MAX_PNG_BYTES", MAX_DECODED + 1)
    assert decode_signature_image(to_b64(over)) == over  # con el tope subido, es válido


# --- Base64 ---------------------------------------------------------------------------------


def test_rejects_empty() -> None:
    assert_rejected("")


@pytest.mark.parametrize("bad", ["***", "no es base64!", "abc", "ñññ", "AAAA====", "AA=A"])
def test_rejects_invalid_base64(bad: str) -> None:
    assert_rejected(bad)


def test_rejects_whitespace_and_newlines() -> None:
    good = to_b64(make_png())
    assert_rejected(good[:10] + " " + good[10:])
    assert_rejected(good[:10] + "\n" + good[10:])
    assert_rejected(good + "\n")
    assert_rejected(" " + good)


def test_rejects_data_uri_prefix() -> None:
    assert_rejected("data:image/png;base64," + to_b64(make_png()))


def test_rejects_decoded_size_over_the_limit() -> None:
    png = make_png(pad_to=MAX_DECODED + 1)
    assert len(png) == MAX_DECODED + 1
    b64 = to_b64(png)
    assert len(b64) <= MAX_B64_CHARS  # pasa el tope de longitud; cae en el de bytes
    assert_rejected(b64)


def test_rejects_string_longer_than_the_limit_without_decoding(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import base64

    def boom(*args: object, **kwargs: object) -> bytes:
        raise AssertionError("no debe decodificarse una cadena demasiado larga")

    monkeypatch.setattr(base64, "b64decode", boom)
    assert_rejected("A" * (MAX_B64_CHARS + 1))


# --- Estructura -----------------------------------------------------------------------------


def test_rejects_wrong_signature() -> None:
    assert_png_rejected(assemble(IHDR, IDAT, IEND, signature=b"\x89PNG\r\n\x1a\x0b"))
    assert_png_rejected(assemble(IHDR, IDAT, IEND, signature=b"GIF89a.."))
    assert_png_rejected(PNG_SIGNATURE[:4])


def test_rejects_ihdr_not_first() -> None:
    assert_png_rejected(assemble(chunk(b"gAMA", struct.pack(">I", 45455)), IHDR, IDAT, IEND))
    assert_png_rejected(assemble(IDAT, IHDR, IEND))


def test_rejects_second_ihdr() -> None:
    assert_png_rejected(assemble(IHDR, IDAT, IHDR, IEND))


@pytest.mark.parametrize("size", [0, 12, 14, 25])
def test_rejects_ihdr_with_wrong_length(size: int) -> None:
    data = (ihdr_data() + b"\x00" * 20)[:size]
    assert_png_rejected(assemble(chunk(b"IHDR", data), IDAT, IEND))


@pytest.mark.parametrize(
    ("width", "height"), [(0, 1), (1, 0), (4001, 1), (1, 4001), (2**32 - 1, 1)]
)
def test_rejects_dimensions_out_of_range(width: int, height: int) -> None:
    assert_png_rejected(make_png(width, height))


@pytest.mark.parametrize(
    ("color_type", "bit_depth"),
    [
        (1, 8),  # color type inexistente
        (5, 8),
        (7, 8),
        (255, 8),
        (2, 1),  # combinaciones no permitidas
        (2, 4),
        (3, 16),
        (4, 4),
        (6, 2),
        (0, 3),
        (0, 0),
        (2, 32),
    ],
)
def test_rejects_invalid_color_type_or_bit_depth(color_type: int, bit_depth: int) -> None:
    assert_png_rejected(make_png(color_type=color_type, bit_depth=bit_depth))


@pytest.mark.parametrize("kwargs", [{"compression": 1}, {"filter_method": 1}, {"interlace": 2}])
def test_rejects_invalid_compression_filter_interlace(kwargs: dict[str, int]) -> None:
    assert_png_rejected(make_png(**kwargs))


def test_rejects_bad_crc_in_ihdr() -> None:
    bad = chunk(b"IHDR", ihdr_data(), crc=0)
    assert_png_rejected(assemble(bad, IDAT, IEND))


def test_rejects_bad_crc_in_idat() -> None:
    bad = chunk(b"IDAT", b"\x78\x9c\x63\x00", crc=0xDEADBEEF)
    assert_png_rejected(assemble(IHDR, bad, IEND))


def test_rejects_bad_crc_in_other_chunk() -> None:
    bad = chunk(b"gAMA", struct.pack(">I", 45455), crc=1)
    assert_png_rejected(assemble(IHDR, bad, IDAT, IEND))


def test_rejects_bad_crc_in_iend() -> None:
    assert_png_rejected(assemble(IHDR, IDAT, chunk(b"IEND", crc=0)))


def test_rejects_missing_idat() -> None:
    assert_png_rejected(assemble(IHDR, IEND))
    assert_png_rejected(assemble(IHDR, chunk(b"gAMA", struct.pack(">I", 45455)), IEND))


def test_rejects_idat_only_after_iend() -> None:
    assert_png_rejected(assemble(IHDR, IEND, IDAT))


def test_rejects_missing_iend() -> None:
    assert_png_rejected(assemble(IHDR, IDAT))
    assert_png_rejected(assemble(IHDR, IDAT, chunk(b"gAMA", struct.pack(">I", 45455))))


def test_rejects_iend_not_last() -> None:
    assert_png_rejected(assemble(IHDR, IDAT, IEND, chunk(b"gAMA", struct.pack(">I", 45455))))
    assert_png_rejected(assemble(IHDR, IDAT, IEND, IEND))


@pytest.mark.parametrize("extra", [b"\x00", b"basura", b"\x00" * 11])
def test_rejects_bytes_after_iend(extra: bytes) -> None:
    assert_png_rejected(make_png() + extra)


def test_rejects_iend_with_data() -> None:
    assert_png_rejected(assemble(IHDR, IDAT, chunk(b"IEND", b"x")))


def test_rejects_chunk_length_larger_than_buffer() -> None:
    lying = chunk(b"IDAT", b"\x78\x9c\x63\x00", length=10_000)
    assert_png_rejected(assemble(IHDR, lying, IEND))
    huge = chunk(b"IDAT", b"\x78\x9c", length=2**31 - 1)
    assert_png_rejected(assemble(IHDR, huge, IEND))


def test_rejects_truncated_chunk_header_and_crc() -> None:
    png = make_png()
    assert_png_rejected(png[:-1])  # falta un byte del CRC de IEND
    assert_png_rejected(png[:-12] + b"\x00\x00")  # cabecera de bloque incompleta


def test_rejects_chunk_length_that_only_fits_without_crc() -> None:
    """La longitud declarada cabe en el buffer pero no deja sitio para el CRC."""
    data = b"\x78\x9c\x63\x00"
    body = struct.pack(">I", len(data) + 2) + b"IDAT" + data
    assert_png_rejected(assemble(IHDR) + body)
