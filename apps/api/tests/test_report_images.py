"""Imágenes del informe PDF (S8 paso 3, M2 de la revisión de seguridad).

Antes de incrustar una foto o la firma se recodifican con Pillow, con un tope de píxeles. Si una
imagen no se puede usar, la función devuelve None (el PDF pone «Imagen no disponible») y deja un
aviso en el log con el id y un código, nunca bytes, nombres ni datos personales. Datos ficticios.
"""

import hashlib
import io
import logging
import uuid
from typing import Any

import pytest
from PIL import Image, ImageFile

from aeris.reports import images
from aeris.reports.images import recode_photo, recode_signature
from tests.photo_helpers import make_jpeg

LOGGER = "aeris.reports.images"
IMAGE_ID = uuid.UUID("00000000-0000-0000-0000-00000000f070")
GPS = b"GPS-LAT-41.38-LON-2.17"


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def jpeg(width: int, height: int, *, mode: str = "RGB", exif: bool = False) -> bytes:
    image = Image.new(mode, (width, height), "gray" if mode == "L" else (200, 120, 40))
    out = io.BytesIO()
    kwargs: dict[str, Any] = {}
    if exif:
        data = Image.Exif()
        data[0x010E] = GPS.decode()  # ImageDescription
        kwargs["exif"] = data
    image.save(out, "JPEG", **kwargs)
    return out.getvalue()


def png(width: int, height: int, *, mode: str = "RGBA", color: Any = (0, 0, 0, 0)) -> bytes:
    out = io.BytesIO()
    Image.new(mode, (width, height), color).save(out, "PNG")
    return out.getvalue()


def photo(data: bytes) -> bytes | None:
    return recode_photo(data, expected_sha256=sha(data), image_id=IMAGE_ID)


def only_record(caplog: pytest.LogCaptureFixture) -> logging.LogRecord:
    records = [r for r in caplog.records if r.name == LOGGER]
    assert len(records) == 1, [r.getMessage() for r in caplog.records]
    return records[0]


# --- Fotos: caso feliz ------------------------------------------------------------------------


def test_photo_is_reencoded_as_a_decodable_jpeg_without_exif() -> None:
    original = jpeg(800, 600, exif=True)
    assert GPS in original  # el dato de partida lleva metadatos
    out = photo(original)
    assert out is not None and out[:2] == b"\xff\xd8"
    assert GPS not in out
    with Image.open(io.BytesIO(out)) as image:
        image.load()
        assert image.format == "JPEG"
        assert image.size == (800, 600)
        assert len(image.getexif()) == 0


def test_large_photo_is_reduced_to_1600_px_keeping_the_ratio() -> None:
    out = photo(jpeg(3000, 2000))
    assert out is not None
    with Image.open(io.BytesIO(out)) as image:
        assert image.size == (1600, 1067)


def test_small_photo_is_not_enlarged() -> None:
    out = photo(jpeg(320, 240))
    assert out is not None
    with Image.open(io.BytesIO(out)) as image:
        assert image.size == (320, 240)


def test_grayscale_photo_comes_out_as_rgb() -> None:
    out = photo(jpeg(200, 100, mode="L"))
    assert out is not None
    with Image.open(io.BytesIO(out)) as image:
        assert image.mode == "RGB"


# --- Fotos: no disponible ---------------------------------------------------------------------


@pytest.mark.parametrize(
    ("label", "data"),
    [
        ("ruido", b"\x00\x01\x02 esto no es una imagen"),
        ("vacía", b""),
        ("truncada", jpeg(800, 600)[:300]),
    ],
)
def test_undecodable_photo_returns_none_and_logs_decode_error(
    label: str, data: bytes, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.WARNING, logger=LOGGER)
    assert photo(data) is None, label
    record = only_record(caplog)
    assert record.levelno == logging.WARNING
    assert record.reason == "decode_error"  # type: ignore[attr-defined]


def test_structurally_valid_jpeg_with_garbage_data_comes_out_clean() -> None:
    # libjpeg es tolerante con los datos entrópicos rotos: Pillow lo decodifica (a un gris). Lo que
    # importa para el PDF es que lo incrustado es siempre un JPEG nuevo y decodificable.
    out = photo(make_jpeg(64, 64))
    assert out is not None
    with Image.open(io.BytesIO(out)) as image:
        image.load()
        assert image.format == "JPEG" and image.size == (64, 64)


def test_png_sent_as_photo_is_rejected(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.WARNING, logger=LOGGER)
    assert photo(png(10, 10)) is None
    assert only_record(caplog).reason == "invalid_format"  # type: ignore[attr-defined]


def test_changed_bytes_do_not_match_the_stored_hash(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.WARNING, logger=LOGGER)
    data = jpeg(100, 100)
    assert recode_photo(data, expected_sha256=sha(b"otra cosa"), image_id=IMAGE_ID) is None
    assert only_record(caplog).reason == "hash_mismatch"  # type: ignore[attr-defined]


def test_hash_is_checked_before_decoding(monkeypatch: pytest.MonkeyPatch) -> None:
    def boom(*args: object, **kwargs: object) -> None:
        raise AssertionError("no debe decodificar con el hash roto")

    monkeypatch.setattr(images.Image, "open", boom)
    assert recode_photo(jpeg(10, 10), expected_sha256="0" * 64, image_id=IMAGE_ID) is None


def test_pixel_limit_is_set_to_the_validator_maximum() -> None:
    assert images.MAX_IMAGE_PIXELS == 16_000_000
    assert Image.MAX_IMAGE_PIXELS == images.MAX_IMAGE_PIXELS


@pytest.mark.parametrize(("w", "h"), [(4001, 4001), (6000, 6000)])  # >1x (aviso) y >2x (error)
def test_photo_over_the_pixel_limit_returns_none(
    w: int, h: int, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.WARNING, logger=LOGGER)
    assert photo(jpeg(w, h)) is None
    assert only_record(caplog).reason == "too_large"  # type: ignore[attr-defined]


def test_photo_at_the_pixel_limit_is_accepted() -> None:
    out = photo(jpeg(4000, 4000))
    assert out is not None
    with Image.open(io.BytesIO(out)) as image:
        assert image.size == (1600, 1600)


def test_truncated_images_are_rejected_even_if_weasyprint_enabled_them(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    # weasyprint/images.py pone ImageFile.LOAD_TRUNCATED_IMAGES = True al importarse (global del
    # proceso). Este módulo lo vuelve a poner a False en cada llamada.
    monkeypatch.setattr(ImageFile, "LOAD_TRUNCATED_IMAGES", True)
    caplog.set_level(logging.WARNING, logger=LOGGER)
    assert photo(jpeg(800, 600)[:400]) is None
    assert recode_signature(png(50, 50)[:60], image_id=IMAGE_ID) is None
    assert [r.reason for r in caplog.records if r.name == LOGGER] == [  # type: ignore[attr-defined]
        "decode_error",
        "decode_error",
    ]


# --- Firma ------------------------------------------------------------------------------------


def test_signature_is_reencoded_as_png_flattened_on_white() -> None:
    from PIL import ImageDraw

    original = Image.new("RGBA", (200, 80), (0, 0, 0, 0))
    ImageDraw.Draw(original).line([(10, 40), (190, 40)], fill=(0, 0, 0, 255), width=4)
    buf = io.BytesIO()
    original.save(buf, "PNG")
    out = recode_signature(buf.getvalue(), image_id=IMAGE_ID)
    assert out is not None and out.startswith(b"\x89PNG\r\n\x1a\n")
    with Image.open(io.BytesIO(out)) as image:
        image.load()
        assert image.size == (200, 80)
        rgb = image.convert("RGB")
        assert rgb.getpixel((2, 2)) == (255, 255, 255)  # lo transparente queda blanco
        assert rgb.getpixel((100, 40)) == (0, 0, 0)  # el trazo se conserva


def test_corrupt_signature_returns_none(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.WARNING, logger=LOGGER)
    broken = png(50, 50)[:60]
    assert recode_signature(broken, image_id=IMAGE_ID) is None
    assert only_record(caplog).reason == "decode_error"  # type: ignore[attr-defined]


def test_jpeg_sent_as_signature_is_rejected(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.WARNING, logger=LOGGER)
    assert recode_signature(jpeg(20, 20), image_id=IMAGE_ID) is None
    assert only_record(caplog).reason == "invalid_format"  # type: ignore[attr-defined]


def test_signature_over_the_pixel_limit_returns_none(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.WARNING, logger=LOGGER)
    big = png(4001, 4001, mode="L", color=255)
    assert recode_signature(big, image_id=IMAGE_ID) is None
    assert only_record(caplog).reason == "too_large"  # type: ignore[attr-defined]


# --- Privacidad del log -----------------------------------------------------------------------


def test_log_has_the_id_and_the_code_but_no_image_content(
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.WARNING, logger=LOGGER)
    data = jpeg(300, 300, exif=True)[:400]  # truncada, con el texto marcador dentro
    assert photo(data) is None
    record = only_record(caplog)
    assert record.image_id == str(IMAGE_ID)  # type: ignore[attr-defined]
    dumped = repr(record.__dict__) + record.getMessage()
    assert "GPS" not in dumped and "LAT" not in dumped
    assert record.exc_info is None  # sin traza: Pillow puede citar rutas o bytes
