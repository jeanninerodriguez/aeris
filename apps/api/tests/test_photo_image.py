"""Validación y limpieza del JPEG de una foto (función pura, sin dependencias)."""

import pytest

from aeris.evidence.image import MAX_DIMENSION, MAX_PHOTO_BYTES, PhotoImageError, sanitize_jpeg
from tests.photo_helpers import EXIF_MARK, SOI, make_jpeg, segment


def invalid(data: bytes) -> None:
    with pytest.raises(PhotoImageError) as exc:
        sanitize_jpeg(data)
    assert exc.value.code == "invalid_photo_image"


def test_valid_jpeg_returns_dimensions_and_the_same_bytes_when_clean() -> None:
    data = make_jpeg(1600, 1200)
    result = sanitize_jpeg(data)
    assert (result.width, result.height) == (1600, 1200)
    assert result.data == data  # nada que quitar: byte a byte igual


def test_exif_gps_is_removed_and_the_rest_is_kept() -> None:
    result = sanitize_jpeg(make_jpeg(exif=True))
    assert EXIF_MARK not in result.data
    assert result.data == make_jpeg()  # equivale al mismo JPEG sin EXIF


def test_comments_and_other_app_segments_are_removed() -> None:
    icc = segment(0xE2, b"ICC_PROFILE\x00" + b"x" * 40)
    adobe = segment(0xEE, b"Adobe\x00\x64\x00\x00\x00\x00\x01")
    photoshop = segment(0xED, b"Photoshop 3.0\x00" + b"y" * 20)
    cleaned = sanitize_jpeg(
        make_jpeg(comment=True, exif=True, extra_segments=(icc, adobe, photoshop))
    )
    assert cleaned.data == make_jpeg()
    assert b"datos personales" not in cleaned.data


def test_jfif_segment_is_kept() -> None:
    assert b"JFIF" in sanitize_jpeg(make_jpeg(exif=True)).data


@pytest.mark.parametrize("kwargs", [{"restart": True}, {"two_scans": True}, {"components": 3}])
def test_restart_markers_progressive_scans_and_color_are_accepted(
    kwargs: dict[str, object],
) -> None:
    data = make_jpeg(**kwargs)  # type: ignore[arg-type]
    assert sanitize_jpeg(data).data == data


@pytest.mark.parametrize("marker", [0xC0, 0xC1, 0xC2])
def test_baseline_extended_and_progressive_are_accepted(marker: int) -> None:
    assert sanitize_jpeg(make_jpeg(sof_marker=marker)).width == 1600


def test_dimension_limits() -> None:
    assert sanitize_jpeg(make_jpeg(MAX_DIMENSION, 1)).width == MAX_DIMENSION
    assert sanitize_jpeg(make_jpeg(1, MAX_DIMENSION)).height == MAX_DIMENSION
    invalid(make_jpeg(MAX_DIMENSION + 1, 100))
    invalid(make_jpeg(100, MAX_DIMENSION + 1))
    invalid(make_jpeg(0, 100))
    invalid(make_jpeg(100, 0))


def test_size_limit_is_enforced_before_parsing() -> None:
    ok = make_jpeg(size=MAX_PHOTO_BYTES)
    assert len(ok) == MAX_PHOTO_BYTES
    assert sanitize_jpeg(ok).width == 1600
    invalid(make_jpeg(size=MAX_PHOTO_BYTES + 1))


@pytest.mark.parametrize(
    "data",
    [
        b"",
        b"\xff",
        b"\xff\xd8",  # solo SOI
        b"\x89PNG\r\n\x1a\n" + b"x" * 100,  # PNG
        b"GIF89a" + b"x" * 100,
        b"%PDF-1.7\n" + b"x" * 100,
        b"<html><script>alert(1)</script></html>",
        b"\xff\xd9" + b"x" * 50,  # empieza por EOI
        b"x" * 2000,
    ],
)
def test_not_a_jpeg_is_rejected(data: bytes) -> None:
    invalid(data)


def test_truncated_files_are_rejected() -> None:
    full = make_jpeg()
    for cut in (3, 10, 25, 60, len(full) - 3, len(full) - 1):
        invalid(full[:cut])


def test_missing_eoi_is_rejected() -> None:
    invalid(make_jpeg(drop_eoi=True))


def test_data_after_eoi_is_rejected() -> None:
    invalid(make_jpeg(trailing=b"<?php system($_GET['c']); ?>"))
    invalid(make_jpeg() + make_jpeg())  # dos JPEG pegados


def test_segment_length_that_does_not_fit_is_rejected() -> None:
    bad = SOI + b"\xff\xdb\xff\xf0" + b"\x00" * 10
    invalid(bad)
    invalid(SOI + b"\xff\xdb\x00\x01")  # longitud menor que 2


def test_no_start_of_frame_or_late_start_of_frame_is_rejected() -> None:
    # SOS antes del SOF: se arma a mano con los segmentos de make_jpeg en otro orden.
    full = make_jpeg()
    sof_at = full.index(b"\xff\xc0")
    sos_at = full.index(b"\xff\xda")
    sof = full[sof_at : full.index(b"\xff\xc4")]
    reordered = (
        full[:sof_at] + full[full.index(b"\xff\xc4") : sos_at] + full[sos_at:-2] + sof + b"\xff\xd9"
    )
    invalid(reordered)


def test_two_start_of_frame_are_rejected() -> None:
    full = make_jpeg()
    sof_at = full.index(b"\xff\xc0")
    sof = full[sof_at : full.index(b"\xff\xc4")]
    invalid(full[:sof_at] + sof + full[sof_at:])


def test_scan_without_start_of_scan_is_rejected() -> None:
    full = make_jpeg()
    invalid(full[: full.index(b"\xff\xda")] + b"\xff\xd9")


@pytest.mark.parametrize("marker", [0xC3, 0xC5, 0xC9, 0xCA, 0xCF, 0xF0, 0xDC, 0xDE, 0x02])
def test_unsupported_markers_are_rejected(marker: int) -> None:
    invalid(make_jpeg(extra_segments=(segment(marker, b"\x00\x01\x02\x03"),)))


def test_unsupported_precision_and_components_are_rejected() -> None:
    invalid(make_jpeg(precision=12))
    invalid(make_jpeg(precision=16))
    invalid(make_jpeg(components=2))
    invalid(make_jpeg(components=4))
    invalid(make_jpeg(components=0))


def test_start_of_image_inside_the_stream_is_rejected() -> None:
    invalid(make_jpeg(extra_segments=(b"\xff\xd8",)))


def test_exif_thumbnail_cannot_smuggle_a_second_image() -> None:
    inner = make_jpeg(40, 30, seed=9)
    exif = segment(0xE1, b"Exif\x00\x00" + inner)
    cleaned = sanitize_jpeg(make_jpeg(extra_segments=(exif,)))
    assert inner not in cleaned.data
    assert cleaned.data == make_jpeg()


def test_cleaning_is_idempotent() -> None:
    once = sanitize_jpeg(make_jpeg(exif=True, comment=True)).data
    assert sanitize_jpeg(once).data == once
