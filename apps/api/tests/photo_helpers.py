"""Utilidades de los tests de fotos: constructor de JPEG, almacenamiento falso y subida por HTTP.

`make_jpeg` fabrica un JPEG estructuralmente válido (SOI, JFIF, DQT, SOF0, DHT, SOS con datos
entrópicos, EOI) que no es una imagen decodificable: el validador de la API no descomprime. Con
sus opciones se fabrican JPEG con EXIF, comentarios, marcadores no permitidos o datos rotos.
"""

import hashlib
import struct
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi.testclient import TestClient

from aeris.evidence.storage import StorageError
from tests.test_auth_http import csrf

SOI = b"\xff\xd8"
EOI = b"\xff\xd9"
EXIF_MARK = b"GPS-LAT-41.38-LON-2.17"


def segment(marker: int, payload: bytes) -> bytes:
    """Segmento con longitud: FF marcador + longitud (incluye sus 2 bytes) + carga."""
    return bytes([0xFF, marker]) + struct.pack(">H", len(payload) + 2) + payload


def make_jpeg(
    width: int = 1600,
    height: int = 1200,
    *,
    seed: int = 0,
    exif: bool = False,
    comment: bool = False,
    extra_segments: tuple[bytes, ...] = (),
    components: int = 1,
    precision: int = 8,
    sof_marker: int = 0xC0,
    restart: bool = False,
    two_scans: bool = False,
    size: int | None = None,
    trailing: bytes = b"",
    drop_eoi: bool = False,
) -> bytes:
    """JPEG mínimo. `seed` cambia los bytes entrópicos (otra foto, otro hash); `size` rellena."""
    jfif = segment(0xE0, b"JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00")
    parts = [SOI, jfif]
    if exif:
        parts.append(segment(0xE1, b"Exif\x00\x00" + EXIF_MARK))
    if comment:
        parts.append(segment(0xFE, b"comentario con datos personales"))
    parts.extend(extra_segments)
    parts.append(segment(0xDB, b"\x00" + b"\x10" * 64))
    sof = bytes([precision]) + struct.pack(">HH", height, width) + bytes([components])
    for index in range(components):
        sof += bytes([index + 1, 0x11, 0])
    parts.append(segment(sof_marker, sof))
    parts.append(segment(0xC4, b"\x00" + b"\x01" + b"\x00" * 15 + b"\x00"))
    sos = bytes([components]) + b"".join(bytes([i + 1, 0x00]) for i in range(components))
    sos += b"\x00\x3f\x00"
    parts.append(segment(0xDA, sos))
    entropy = bytes([1 + seed % 200, 1 + (seed // 200) % 200, 0x34, 0xFF, 0x00, 0x56])
    if restart:
        entropy += b"\xff\xd0\x12\xff\xd1\x13"
    if size is not None:
        used = sum(len(p) for p in parts) + len(entropy) + 2
        entropy += b"\x07" * max(0, size - used)
    parts.append(entropy)
    if two_scans:
        parts.append(segment(0xDA, sos))
        parts.append(b"\x21\x22")
    if not drop_eoi:
        parts.append(EOI)
    parts.append(trailing)
    return b"".join(parts)


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


class MemoryStorage:
    """Almacenamiento falso en memoria (misma interfaz que `Storage`), con fallos a petición."""

    def __init__(self) -> None:
        self.objects: dict[str, bytes] = {}
        self.put_calls: list[str] = []
        self.delete_calls: list[str] = []
        self.fail_put = False
        self.fail_get = False
        self.fail_delete = False

    def put(self, key: str, data: bytes, content_type: str) -> None:
        self.put_calls.append(key)
        if self.fail_put:
            raise StorageError("put")
        self.objects[key] = data

    def get(self, key: str) -> bytes:
        if self.fail_get or key not in self.objects:
            raise StorageError("get")
        return self.objects[key]

    def delete(self, key: str) -> None:
        self.delete_calls.append(key)
        if self.fail_delete:
            raise StorageError("delete")
        self.objects.pop(key, None)


def photos_url(wo_id: str) -> str:
    return f"/api/v1/work-orders/{wo_id}/photos"


def upload(
    api: TestClient,
    wo_id: str,
    data: bytes,
    *,
    sha: str | None = None,
    captured_at: datetime | str | None = "recent",
    drop_sha: bool = False,
    headers: dict[str, str] | None = None,
) -> Any:
    """POST multipart de una foto. `captured_at="recent"` envía hace un minuto; None no la envía."""
    fields: dict[str, str] = {}
    if not drop_sha:
        fields["sha256"] = sha if sha is not None else sha256(data)
    if captured_at == "recent":
        captured_at = datetime.now(UTC) - timedelta(minutes=1)
    if isinstance(captured_at, datetime):
        captured_at = captured_at.isoformat()
    if captured_at is not None:
        fields["captured_at"] = captured_at
    return api.post(
        photos_url(wo_id),
        files={"file": ("foto.jpg", data, "image/jpeg")},
        data=fields,
        headers=headers if headers is not None else csrf(api),
    )
