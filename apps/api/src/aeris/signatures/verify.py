"""Verificación de integridad de una firma ya guardada (función pura, sin BD ni FastAPI).

Los hashes se recalculan en el servidor sobre lo guardado; nada de lo que llega aquí se da por
bueno. Verify recanoniza el TEXTO; además exige que cada UUID del snapshot (work_order.id,
work_order.equipment_ids[], technician.user_id y photos[].id) sea exactamente
`str(uuid.UUID(valor))`, es decir, la forma que produce `build_snapshot` (minúsculas, con guiones).
Cada `photos[].sha256` debe ser un SHA-256 en minúsculas hexadecimales.
"""

import hmac
import json
import re
import uuid
from typing import Any

from aeris.signatures.snapshot import canonical_json, png_sha256, snapshot_sha256


class SignatureIntegrityError(Exception):
    """La firma guardada no es íntegra. `code` es un código estable."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


def _no_duplicates(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in pairs:
        if key in result:
            raise SignatureIntegrityError("duplicate_key")
        result[key] = value
    return result


def _same(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


def _canonical_uuid(value: Any) -> bool:
    if not isinstance(value, str):
        return False
    try:
        return str(uuid.UUID(value)) == value
    except ValueError:
        return False


def _is_sha256(value: Any) -> bool:
    return isinstance(value, str) and re.fullmatch(r"[0-9a-f]{64}", value) is not None


def _check_uuids(parsed: dict[str, Any]) -> None:
    work_order = parsed.get("work_order")
    technician = parsed.get("technician")
    if not isinstance(work_order, dict) or not isinstance(technician, dict):
        raise SignatureIntegrityError("uuid_not_canonical")
    equipment_ids = work_order.get("equipment_ids")
    if not isinstance(equipment_ids, list):
        raise SignatureIntegrityError("uuid_not_canonical")
    # Las firmas anteriores a S6 llevan `photos: []`; alguna prueba antigua ni la clave.
    photos = parsed.get("photos", [])
    if not isinstance(photos, list) or not all(isinstance(p, dict) for p in photos):
        raise SignatureIntegrityError("uuid_not_canonical")
    values = [work_order.get("id"), *equipment_ids, technician.get("user_id")]
    values += [p.get("id") for p in photos]
    if not all(_canonical_uuid(v) for v in values):
        raise SignatureIntegrityError("uuid_not_canonical")
    if not all(_is_sha256(p.get("sha256")) for p in photos):
        raise SignatureIntegrityError("uuid_not_canonical")


def verify_stored_signature(
    snapshot_text: str, snapshot_sha256_stored: str, png: bytes, png_sha256_stored: str
) -> None:
    try:
        parsed = json.loads(snapshot_text, object_pairs_hook=_no_duplicates)
    except SignatureIntegrityError:
        raise
    except (ValueError, RecursionError):
        raise SignatureIntegrityError("not_canonical") from None
    if not isinstance(parsed, dict):
        raise SignatureIntegrityError("not_canonical")

    try:
        raw = snapshot_text.encode("utf-8")
        canonical = canonical_json(parsed)
    except UnicodeEncodeError:  # surrogate suelto (literal o escapado): no es texto canónico
        raise SignatureIntegrityError("not_canonical") from None
    if canonical != raw:
        raise SignatureIntegrityError("not_canonical")
    if not _same(snapshot_sha256(raw), snapshot_sha256_stored):
        raise SignatureIntegrityError("snapshot_hash_mismatch")

    computed_png = png_sha256(png)
    if not _same(computed_png, png_sha256_stored):
        raise SignatureIntegrityError("png_hash_mismatch")
    declared = parsed.get("png_sha256")
    if not isinstance(declared, str) or not _same(computed_png, declared):
        raise SignatureIntegrityError("png_hash_in_snapshot_mismatch")
    _check_uuids(parsed)
