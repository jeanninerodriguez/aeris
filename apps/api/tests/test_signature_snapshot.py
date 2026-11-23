"""Instantánea canónica de la firma y sus hashes: funciones puras, sin BD."""

import dataclasses
import hashlib
import json
import uuid
from datetime import UTC, datetime, timedelta, timezone
from decimal import Decimal

import pytest

from aeris.signatures.snapshot import (
    AnswerInput,
    PhotoInput,
    SignatureImageError,
    SnapshotInput,
    build_snapshot,
    canonical_json,
    normalize_signer_field,
    png_sha256,
    sha256_hex,
    snapshot_sha256,
    validate_png,
)

PNG_HEADER = b"\x89PNG\r\n\x1a\n"
PNG = PNG_HEADER + b"datos-de-firma"
WO_ID = uuid.UUID("11111111-1111-1111-1111-111111111111")
EQ_1 = uuid.UUID("22222222-2222-2222-2222-222222222222")
EQ_2 = uuid.UUID("00000000-0000-0000-0000-000000000003")
TECH = uuid.UUID("33333333-3333-3333-3333-333333333333")
SIGNED_AT = datetime(2026, 11, 20, 10, 30, 15, 123456, tzinfo=UTC)


def make_input(**overrides: object) -> SnapshotInput:
    base = SnapshotInput(
        work_order_id=WO_ID,
        work_order_type="preventive",
        equipment_ids=(EQ_1, EQ_2),
        template_code="split",
        template_version=1,
        answers=(
            AnswerInput("filters", "ok", None),
            AnswerInput("drain", "incident", "Obstruido, limpiado"),
        ),
        measurements={
            "supply_air_temp_c": Decimal("9"),
            "return_air_temp_c": Decimal("24.5"),
            "air_speed_ms": None,
        },
        signer_name="María Núñez",
        signer_role="Responsable de la instalación",
        technician_id=TECH,
        signed_at=SIGNED_AT,
        png_sha256=png_sha256(PNG),
    )
    return dataclasses.replace(base, **overrides)


def digest(inp: SnapshotInput) -> str:
    return snapshot_sha256(canonical_json(build_snapshot(inp)))


def test_same_input_same_hash() -> None:
    assert digest(make_input()) == digest(make_input())


def test_changing_a_measurement_changes_hash() -> None:
    changed = make_input(
        measurements={
            "supply_air_temp_c": Decimal("9.01"),
            "return_air_temp_c": Decimal("24.5"),
            "air_speed_ms": None,
        }
    )
    assert digest(changed) != digest(make_input())


def test_changing_an_answer_changes_hash() -> None:
    changed = make_input(
        answers=(AnswerInput("filters", "na", None), AnswerInput("drain", "incident", "x"))
    )
    assert digest(changed) != digest(make_input())


def test_changing_signer_changes_hash() -> None:
    assert digest(make_input(signer_name="Otra Persona")) != digest(make_input())
    assert digest(make_input(signer_role="Gerente")) != digest(make_input())


def test_changing_png_changes_hash() -> None:
    other = png_sha256(PNG + b"x")
    assert digest(make_input(png_sha256=other)) != digest(make_input())


def test_input_order_does_not_change_hash() -> None:
    reordered_answers = make_input(
        answers=(
            AnswerInput("drain", "incident", "Obstruido, limpiado"),
            AnswerInput("filters", "ok", None),
        ),
        measurements={
            "air_speed_ms": None,
            "return_air_temp_c": Decimal("24.5"),
            "supply_air_temp_c": Decimal("9"),
        },
    )
    assert digest(reordered_answers) == digest(make_input())


def test_equipment_order_is_kept() -> None:
    snap = build_snapshot(make_input())
    assert snap["work_order"]["equipment_ids"] == [str(EQ_1), str(EQ_2)]


def test_measurements_are_text_with_two_decimals() -> None:
    snap = build_snapshot(make_input())
    assert snap["measurements"] == {
        "air_speed_ms": None,
        "return_air_temp_c": "24.50",
        "supply_air_temp_c": "9.00",
    }


def test_snapshot_shape() -> None:
    snap = build_snapshot(make_input())
    assert snap["snapshot_version"] == 1
    assert snap["template"] == {"code": "split", "version": 1}
    assert snap["technician"] == {"user_id": str(TECH)}
    assert snap["signer"] == {"name": "María Núñez", "role": "Responsable de la instalación"}
    assert snap["photos"] == []
    assert snap["png_sha256"] == png_sha256(PNG)
    assert [a["item_code"] for a in snap["answers"]] == ["drain", "filters"]


def test_signed_at_is_utc_iso_with_z_and_six_decimals() -> None:
    assert build_snapshot(make_input())["signed_at"] == "2026-11-20T10:30:15.123456Z"
    whole = make_input(signed_at=datetime(2026, 11, 20, 10, 30, 15, tzinfo=UTC))
    assert build_snapshot(whole)["signed_at"] == "2026-11-20T10:30:15.000000Z"
    madrid = timezone(timedelta(hours=1))
    local = make_input(signed_at=SIGNED_AT.astimezone(madrid))
    assert build_snapshot(local)["signed_at"] == "2026-11-20T10:30:15.123456Z"


def test_signed_at_without_timezone_is_rejected() -> None:
    with pytest.raises(ValueError):
        build_snapshot(make_input(signed_at=datetime(2026, 11, 20, 10, 30)))


def test_canonical_json_is_compact_sorted_utf8() -> None:
    raw = canonical_json({"b": 1, "a": "ñandú"})
    assert raw == b'{"a":"\xc3\xb1and\xc3\xba","b":1}'
    assert b"\\u" not in canonical_json(build_snapshot(make_input()))


def test_hashes_are_sha256_of_the_stored_utf8_text() -> None:
    raw = canonical_json(build_snapshot(make_input()))
    text = raw.decode()
    assert json.loads(text)["signer"]["name"] == "María Núñez"
    assert snapshot_sha256(raw) == hashlib.sha256(text.encode("utf-8")).hexdigest()
    assert png_sha256(PNG) == hashlib.sha256(PNG).hexdigest()
    assert sha256_hex(b"abc") == hashlib.sha256(b"abc").hexdigest()


def test_validate_png_accepts_valid_and_limit() -> None:
    validate_png(PNG)
    validate_png(PNG_HEADER + b"0" * (204800 - len(PNG_HEADER)))


def test_validate_png_rejects_too_large() -> None:
    with pytest.raises(SignatureImageError) as exc:
        validate_png(PNG_HEADER + b"0" * (204801 - len(PNG_HEADER)))
    assert exc.value.code == "signature_png_too_large"


@pytest.mark.parametrize("data", [b"", b"GIF89a....", b"\x89PNG", b"x" + PNG])
def test_validate_png_rejects_non_png(data: bytes) -> None:
    with pytest.raises(SignatureImageError) as exc:
        validate_png(data)
    assert exc.value.code == "invalid_signature_png"


def test_normalize_trims_and_accepts_bounds() -> None:
    assert normalize_signer_field("  Ana  ") == "Ana"
    assert normalize_signer_field("a" * 120) == "a" * 120
    assert normalize_signer_field(" " + "a" * 120 + " ") == "a" * 120


@pytest.mark.parametrize("value", ["", "   ", "\t\n", "a" * 121, " " + "a" * 121])
def test_normalize_rejects_empty_and_too_long(value: str) -> None:
    with pytest.raises(ValueError):
        normalize_signer_field(value)


# --- OT sin plantilla -----------------------------------------------------------------------


def make_untemplated(**overrides: object) -> SnapshotInput:
    return make_input(
        template_code=None,
        template_version=None,
        answers=(),
        measurements={},
        **overrides,
    )


def test_snapshot_without_template_has_exact_shape() -> None:
    assert build_snapshot(make_untemplated()) == {
        "snapshot_version": 1,
        "work_order": {
            "id": str(WO_ID),
            "type": "preventive",
            "equipment_ids": [str(EQ_1), str(EQ_2)],
        },
        "template": None,
        "answers": [],
        "measurements": {},
        "signer": {"name": "María Núñez", "role": "Responsable de la instalación"},
        "technician": {"user_id": str(TECH)},
        "signed_at": "2026-11-20T10:30:15.123456Z",
        "png_sha256": png_sha256(PNG),
        "photos": [],
    }


PHOTO_A = uuid.UUID("aaaaaaaa-0000-4000-8000-000000000001")
PHOTO_B = uuid.UUID("bbbbbbbb-0000-4000-8000-000000000002")


def test_photos_default_to_empty_so_existing_callers_and_signatures_are_unchanged() -> None:
    assert make_input().photos == ()
    assert build_snapshot(make_input())["photos"] == []


def test_photos_are_listed_with_id_hash_and_utc_capture_time_sorted_by_id() -> None:
    zone = timezone(timedelta(hours=1))
    photos = (
        PhotoInput(PHOTO_B, "b" * 64, datetime(2026, 11, 24, 10, 0, 0, 5, tzinfo=zone)),
        PhotoInput(PHOTO_A, "a" * 64, datetime(2026, 11, 24, 8, 30, tzinfo=UTC)),
    )
    snap = build_snapshot(make_input(photos=photos))
    assert snap["snapshot_version"] == 1
    assert snap["photos"] == [
        {"captured_at": "2026-11-24T08:30:00.000000Z", "id": str(PHOTO_A), "sha256": "a" * 64},
        {"captured_at": "2026-11-24T09:00:00.000005Z", "id": str(PHOTO_B), "sha256": "b" * 64},
    ]


def test_photo_order_does_not_change_the_snapshot_hash() -> None:
    first = PhotoInput(PHOTO_A, "a" * 64, SIGNED_AT)
    second = PhotoInput(PHOTO_B, "b" * 64, SIGNED_AT)
    assert digest(make_input(photos=(first, second))) == digest(make_input(photos=(second, first)))


def test_replacing_a_photo_changes_the_snapshot_hash() -> None:
    original = PhotoInput(PHOTO_A, "a" * 64, SIGNED_AT)
    swapped = PhotoInput(PHOTO_A, "c" * 64, SIGNED_AT)
    assert digest(make_input(photos=(original,))) != digest(make_input(photos=(swapped,)))
    assert digest(make_input(photos=(original,))) != digest(make_input())


def test_photo_capture_time_must_have_a_time_zone() -> None:
    naive = PhotoInput(PHOTO_A, "a" * 64, datetime(2026, 11, 24, 10, 0))
    with pytest.raises(ValueError):
        build_snapshot(make_input(photos=(naive,)))


def test_snapshot_without_template_keeps_the_template_key_as_null() -> None:
    snap = build_snapshot(make_untemplated())
    assert "template" in snap
    assert snap["template"] is None
    assert '"template":null' in canonical_json(snap).decode()


def test_snapshot_without_template_hash_is_deterministic_and_differs_from_templated() -> None:
    assert digest(make_untemplated()) == digest(make_untemplated())
    assert digest(make_untemplated()) != digest(make_input())


@pytest.mark.parametrize(("code", "version"), [("split", None), (None, 1), ("", None), (None, 0)])
def test_template_code_and_version_must_be_both_or_neither(
    code: str | None, version: int | None
) -> None:
    with pytest.raises(ValueError):
        build_snapshot(make_input(template_code=code, template_version=version))


def test_order_without_template_rejects_answers_or_measurements() -> None:
    with pytest.raises(ValueError):
        build_snapshot(make_input(template_code=None, template_version=None))  # trae respuestas
    with pytest.raises(ValueError):
        build_snapshot(
            dataclasses.replace(
                make_untemplated(), measurements={"supply_air_temp_c": Decimal("9")}
            )
        )
