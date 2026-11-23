"""Verificación de integridad de una firma guardada (R3): funciones puras, sin BD."""

import json
import uuid
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

import pytest

from aeris.signatures.snapshot import (
    AnswerInput,
    SnapshotInput,
    build_snapshot,
    canonical_json,
    png_sha256,
    snapshot_sha256,
)
from aeris.signatures.verify import SignatureIntegrityError, verify_stored_signature
from tests.signature_helpers import make_png

PNG = make_png()
WO_ID = uuid.UUID("aaaaaaaa-1111-4111-8111-bbbbbbbbbbbb")
EQ = uuid.UUID("cccccccc-2222-4222-8222-dddddddddddd")
TECH = uuid.UUID("eeeeeeee-3333-4333-8333-ffffffffffff")


def snapshot_dict(png: bytes = PNG) -> dict[str, Any]:
    return build_snapshot(
        SnapshotInput(
            work_order_id=WO_ID,
            work_order_type="preventive",
            equipment_ids=(EQ,),
            template_code="split",
            template_version=1,
            answers=(AnswerInput("filters", "ok", None),),
            measurements={"supply_air_temp_c": Decimal("9")},
            signer_name="María Núñez",
            signer_role="Titular",
            technician_id=TECH,
            signed_at=datetime(2026, 11, 20, 10, 30, tzinfo=UTC),
            png_sha256=png_sha256(png),
        )
    )


def stored(text: str, png: bytes = PNG) -> tuple[str, str, bytes, str]:
    """Lo que habría en BD para ese texto: (snapshot, sha del texto, png, sha del png)."""
    return text, snapshot_sha256(text.encode("utf-8")), png, png_sha256(png)


def canonical_text(obj: dict[str, Any]) -> str:
    return canonical_json(obj).decode("utf-8")


def code_of(text: str, snap_sha: str, png: bytes, png_sha: str) -> str:
    with pytest.raises(SignatureIntegrityError) as exc:
        verify_stored_signature(text, snap_sha, png, png_sha)
    return exc.value.code


def test_valid_signature_passes() -> None:
    verify_stored_signature(*stored(canonical_text(snapshot_dict())))


def test_valid_signature_without_template_passes() -> None:
    snap = snapshot_dict()
    snap["template"] = None
    snap["answers"] = []
    snap["measurements"] = {}
    verify_stored_signature(*stored(canonical_text(snap)))


def test_duplicate_key_at_top_level() -> None:
    text = canonical_text(snapshot_dict())
    dup = text[:-1] + ',"snapshot_version":1}'
    assert code_of(*stored(dup)) == "duplicate_key"


def test_duplicate_key_nested() -> None:
    text = canonical_text(snapshot_dict())
    dup = text.replace('"signer":{', '"signer":{"name":"otro",', 1)
    assert dup != text
    assert code_of(*stored(dup)) == "duplicate_key"


def test_duplicate_key_inside_array_element() -> None:
    text = canonical_text(snapshot_dict())
    dup = text.replace('"answers":[{', '"answers":[{"result":"na",', 1)
    assert dup != text
    assert code_of(*stored(dup)) == "duplicate_key"


def test_duplicate_key_wins_over_hash_checks() -> None:
    """Aunque el hash guardado sea el del texto con duplicados, se rechaza por la clave repetida."""
    text = canonical_text(snapshot_dict())
    dup = text[:-1] + ',"png_sha256":"' + "0" * 64 + '"}'
    assert code_of(*stored(dup)) == "duplicate_key"


def test_not_canonical_with_whitespace() -> None:
    text = json.dumps(snapshot_dict(), sort_keys=True, ensure_ascii=False)  # con espacios
    assert " " in text.replace("María Núñez", "")
    assert code_of(*stored(text)) == "not_canonical"


def test_not_canonical_with_unsorted_keys() -> None:
    obj = snapshot_dict()
    text = json.dumps(obj, sort_keys=False, separators=(",", ":"), ensure_ascii=False)
    assert text != canonical_text(obj)
    assert code_of(*stored(text)) == "not_canonical"


def test_not_canonical_with_unicode_escapes() -> None:
    text = json.dumps(snapshot_dict(), sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    assert "\\u00f1" in text  # ñ escapada
    assert code_of(*stored(text)) == "not_canonical"


@pytest.mark.parametrize("text", ["", "no es json", '{"a":', "[]", '"texto"', "null", "1"])
def test_not_json_object_is_not_canonical(text: str) -> None:
    assert code_of(*stored(text)) == "not_canonical"


def test_snapshot_hash_altered() -> None:
    text, _, png, png_sha = stored(canonical_text(snapshot_dict()))
    assert code_of(text, "0" * 64, png, png_sha) == "snapshot_hash_mismatch"


def test_snapshot_text_altered_but_still_canonical() -> None:
    """Se cambia el nombre del firmante y se deja el hash de la columna: no cuadra."""
    original = canonical_text(snapshot_dict())
    _, snap_sha, png, png_sha = stored(original)
    other = snapshot_dict()
    other["signer"]["name"] = "Otra Persona"
    assert code_of(canonical_text(other), snap_sha, png, png_sha) == "snapshot_hash_mismatch"


def test_png_hash_altered() -> None:
    text, snap_sha, png, _ = stored(canonical_text(snapshot_dict()))
    assert code_of(text, snap_sha, png, "f" * 64) == "png_hash_mismatch"


def test_png_altered_with_matching_column_hash_but_different_from_snapshot() -> None:
    """Alguien cambia la imagen y su hash en la columna; el hash dentro del snapshot lo delata."""
    text, snap_sha, _, _ = stored(canonical_text(snapshot_dict()))
    other_png = make_png(2, 2)
    assert code_of(text, snap_sha, other_png, png_sha256(other_png)) == (
        "png_hash_in_snapshot_mismatch"
    )


def test_png_altered_without_updating_column_hash() -> None:
    text, snap_sha, _, png_sha = stored(canonical_text(snapshot_dict()))
    assert code_of(text, snap_sha, make_png(2, 2), png_sha) == "png_hash_mismatch"


def test_snapshot_without_png_hash_key() -> None:
    snap = snapshot_dict()
    del snap["png_sha256"]
    assert code_of(*stored(canonical_text(snap))) == "png_hash_in_snapshot_mismatch"


# --- UUID en mayúsculas ---------------------------------------------------------------------


def test_uppercase_uuid_is_detected_by_verify() -> None:
    """Un UUID en mayúsculas no es el que produce `build_snapshot` (`str(UUID)`, minúsculas).

    Aunque el texto siga siendo canónico y los hashes cuadren, verify exige que cada UUID del
    snapshot cumpla `str(uuid.UUID(valor)) == valor`; si no, `uuid_not_canonical`.
    """
    snap = snapshot_dict()
    snap["work_order"]["id"] = snap["work_order"]["id"].upper()
    snap["technician"]["user_id"] = snap["technician"]["user_id"].upper()
    assert snap["work_order"]["id"] != str(WO_ID)
    assert snap["technician"]["user_id"] != str(TECH)
    assert canonical_text(snap) != canonical_text(snapshot_dict())
    assert code_of(*stored(canonical_text(snap))) == "uuid_not_canonical"


def test_uppercase_work_order_id_only() -> None:
    snap = snapshot_dict()
    snap["work_order"]["id"] = str(WO_ID).upper()
    assert code_of(*stored(canonical_text(snap))) == "uuid_not_canonical"


def test_uppercase_technician_user_id_only() -> None:
    snap = snapshot_dict()
    snap["technician"]["user_id"] = str(TECH).upper()
    assert code_of(*stored(canonical_text(snap))) == "uuid_not_canonical"


@pytest.mark.parametrize("position", [0, 1, 2])
def test_uppercase_equipment_id_in_a_list_of_several(position: int) -> None:
    other_a = str(uuid.UUID("11111111-aaaa-4aaa-8aaa-111111111111"))
    other_b = str(uuid.UUID("22222222-bbbb-4bbb-8bbb-222222222222"))
    ids = [other_a, other_b, str(EQ)]
    ids[position] = ids[position].upper()
    snap = snapshot_dict()
    snap["work_order"]["equipment_ids"] = ids
    assert code_of(*stored(canonical_text(snap))) == "uuid_not_canonical"


def test_several_lowercase_equipment_ids_pass() -> None:
    snap = snapshot_dict()
    snap["work_order"]["equipment_ids"] = [
        str(EQ),
        "11111111-aaaa-4aaa-8aaa-111111111111",
        "22222222-bbbb-4bbb-8bbb-222222222222",
    ]
    verify_stored_signature(*stored(canonical_text(snap)))


@pytest.mark.parametrize(
    "form",
    [
        lambda u: u.hex,  # sin guiones
        lambda u: "{" + str(u) + "}",  # con llaves
        lambda u: "urn:uuid:" + str(u),  # URN
        lambda u: " " + str(u),  # con espacio
    ],
    ids=["no_hyphens", "braces", "urn", "leading_space"],
)
@pytest.mark.parametrize("where", ["work_order_id", "equipment_id", "technician_id"])
def test_non_canonical_uuid_forms_are_detected(where: str, form: Any) -> None:
    snap = snapshot_dict()
    if where == "work_order_id":
        snap["work_order"]["id"] = form(WO_ID)
    elif where == "equipment_id":
        snap["work_order"]["equipment_ids"] = [form(EQ)]
    else:
        snap["technician"]["user_id"] = form(TECH)
    assert code_of(*stored(canonical_text(snap))) == "uuid_not_canonical"


@pytest.mark.parametrize("value", ["no-es-un-uuid", "", "1234", None, 7, ["x"]])
@pytest.mark.parametrize("where", ["work_order_id", "equipment_id", "technician_id"])
def test_value_that_is_not_a_uuid_is_uuid_not_canonical(where: str, value: Any) -> None:
    """Decisión: un valor que ni siquiera es un UUID (o ni es texto) usa el mismo código."""
    snap = snapshot_dict()
    if where == "work_order_id":
        snap["work_order"]["id"] = value
    elif where == "equipment_id":
        snap["work_order"]["equipment_ids"] = [value]
    else:
        snap["technician"]["user_id"] = value
    assert code_of(*stored(canonical_text(snap))) == "uuid_not_canonical"


def test_empty_equipment_ids_pass() -> None:
    snap = snapshot_dict()
    snap["work_order"]["equipment_ids"] = []
    verify_stored_signature(*stored(canonical_text(snap)))


def test_missing_equipment_ids_key_is_uuid_not_canonical() -> None:
    snap = snapshot_dict()
    del snap["work_order"]["equipment_ids"]
    assert code_of(*stored(canonical_text(snap))) == "uuid_not_canonical"


@pytest.mark.parametrize("value", [None, "x", 5, {"a": 1}])
def test_equipment_ids_that_is_not_a_list_is_uuid_not_canonical(value: Any) -> None:
    snap = snapshot_dict()
    snap["work_order"]["equipment_ids"] = value
    assert code_of(*stored(canonical_text(snap))) == "uuid_not_canonical"


def test_signature_with_photos_passes() -> None:
    snap = snapshot_dict()
    snap["photos"] = [
        {
            "captured_at": "2026-11-24T08:30:00.000000Z",
            "id": "aaaaaaaa-0000-4000-8000-000000000001",
            "sha256": "a" * 64,
        }
    ]
    verify_stored_signature(*stored(canonical_text(snap)))


def test_signature_without_photos_key_or_with_empty_list_still_passes() -> None:
    """Las firmas anteriores a S6 llevan `photos: []` (y alguna prueba antigua ni la clave)."""
    snap = snapshot_dict()
    assert snap["photos"] == []
    verify_stored_signature(*stored(canonical_text(snap)))
    del snap["photos"]
    verify_stored_signature(*stored(canonical_text(snap)))


@pytest.mark.parametrize(
    "photos",
    [
        "x",
        [{"id": "no-es-uuid", "sha256": "a" * 64, "captured_at": "x"}],
        [{"id": "AAAAAAAA-0000-4000-8000-000000000001", "sha256": "a" * 64, "captured_at": "x"}],
        [{"id": "aaaaaaaa-0000-4000-8000-000000000001", "sha256": "A" * 64, "captured_at": "x"}],
        [{"id": "aaaaaaaa-0000-4000-8000-000000000001", "sha256": "abc", "captured_at": "x"}],
        ["x"],
    ],
    ids=["not_a_list", "bad_uuid", "uppercase_uuid", "uppercase_sha", "short_sha", "not_a_dict"],
)
def test_malformed_photos_are_rejected(photos: Any) -> None:
    snap = snapshot_dict()
    snap["photos"] = photos
    assert code_of(*stored(canonical_text(snap))) == "uuid_not_canonical"


@pytest.mark.parametrize("section", ["work_order", "technician"])
def test_missing_or_non_dict_section_is_uuid_not_canonical(section: str) -> None:
    snap = snapshot_dict()
    snap[section] = "x"
    assert code_of(*stored(canonical_text(snap))) == "uuid_not_canonical"
    del snap[section]
    assert code_of(*stored(canonical_text(snap))) == "uuid_not_canonical"


@pytest.mark.parametrize(
    "text",
    ['{"a":"\\ud800"}', '{"a":"x\\udc00y"}', '{"a":"\ud800"}', '{"a":"ab\udc00cd"}'],
    ids=["escaped_high", "escaped_low_in_text", "literal_high", "literal_low_in_text"],
)
def test_lone_surrogate_in_stored_text_is_not_canonical(text: str) -> None:
    """Escapado (\\ud800) o literal: SignatureIntegrityError, nunca UnicodeEncodeError."""
    assert code_of(text, "0" * 64, PNG, png_sha256(PNG)) == "not_canonical"
