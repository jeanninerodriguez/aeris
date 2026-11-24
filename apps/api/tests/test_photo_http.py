"""Fotos de una OT por HTTP: subir, listar, servir y borrar (S6, paso 2).

Con un almacenamiento falso en memoria (nunca Garage). Datos ficticios. Las OT de estos tests no
llevan plantilla de checklist (equipos «ducted»), así que solo importan las fotos y la firma.
"""

import logging
import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, event, text
from sqlalchemy.orm import Session, sessionmaker

from aeris.evidence.image import MAX_PHOTO_BYTES
from aeris.evidence.storage import get_storage
from tests.conftest import TENANT_A, TENANT_B
from tests.photo_helpers import (
    EXIF_MARK,
    MemoryStorage,
    make_jpeg,
    photos_url,
    sha256,
    upload,
)
from tests.test_auth_http import csrf
from tests.wo_helpers import (
    MANAGER,
    TECH,
    as_user,
    audit_rows,
    insert_work_order,
    make_site,
    new_user,
    sign_work_order,
    work_order_row,
)

MAX_PHOTOS = 10


@pytest.fixture
def storage(api: TestClient) -> MemoryStorage:
    memory = MemoryStorage()
    api.app.dependency_overrides[get_storage] = lambda: memory  # type: ignore[attr-defined]
    return memory


def photo_wo(
    admin: Engine, *, status: str = "in_progress", tenant: str = TENANT_A
) -> tuple[str, dict[str, str]]:
    tech = new_user(admin, TECH, tenant)
    wo = insert_work_order(admin, make_site(admin, tenant), status=status, technician=tech["id"])
    return wo, tech


def rows(admin: Engine, wo: str) -> list[Any]:
    with admin.connect() as conn:
        return list(
            conn.execute(
                text("SELECT * FROM wo_photo WHERE work_order_id = :w ORDER BY captured_at, id"),
                {"w": wo},
            ).mappings()
        )


def photo_audits(admin: Engine, wo: str) -> list[Any]:
    return [r for r in audit_rows(admin, wo) if r["action_type"].startswith("photo.")]


def set_unlocked(admin: Engine, wo: str, blocks: str) -> None:
    """`blocks` es un literal SQL de array, p. ej. ARRAY['photos']."""
    with admin.begin() as conn:
        conn.execute(
            text(f"UPDATE work_order SET unlocked_blocks = {blocks} WHERE id = :i"), {"i": wo}
        )


def code_of(response: Any) -> str:
    return str(response.json()["error"]["code"])


def key_of(wo: str, photo_id: str, tenant: str = TENANT_A) -> str:
    return f"{tenant}/work-orders/{wo}/photos/{photo_id}.jpg"


# ---- Subida ------------------------------------------------------------------------------


def test_upload_stores_the_object_the_row_and_the_audit(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    data = make_jpeg(1600, 1200)
    captured = datetime.now(UTC) - timedelta(minutes=3)
    response = upload(api, wo, data, captured_at=captured)
    assert response.status_code == 201, response.text
    body = response.json()
    assert set(body) == {
        "id",
        "captured_at",
        "captured_at_source",
        "uploaded_at",
        "sha256",
        "size_bytes",
        "width",
        "height",
    }
    assert body["sha256"] == sha256(data) and body["size_bytes"] == len(data)
    assert (body["width"], body["height"]) == (1600, 1200)
    assert body["captured_at_source"] == "device"
    assert datetime.fromisoformat(body["captured_at"]) == captured
    key = key_of(wo, body["id"])
    assert storage.objects == {key: data}
    [row] = rows(tadmin, wo)
    assert str(row["id"]) == body["id"] and row["storage_key"] == key
    assert str(row["uploaded_by"]) == tech["id"] and row["sha256"] == body["sha256"]
    [audit] = photo_audits(tadmin, wo)
    assert audit["action_type"] == "photo.upload" and str(audit["user_id"]) == tech["id"]
    assert audit["delta_payload"] == {
        "photo_id": body["id"],
        "sha256": body["sha256"],
        "size_bytes": len(data),
        "captured_at": body["captured_at"],
        "captured_at_source": "device",
    }


def test_exif_is_removed_before_storing_and_the_stored_hash_is_of_the_clean_bytes(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    dirty = make_jpeg(exif=True, comment=True)
    response = upload(api, wo, dirty)  # el hash del cliente es el de lo que envía
    assert response.status_code == 201, response.text
    [stored] = storage.objects.values()
    assert EXIF_MARK not in stored and stored == make_jpeg()
    body = response.json()
    assert body["sha256"] == sha256(stored) != sha256(dirty)
    assert body["size_bytes"] == len(stored)
    assert rows(tadmin, wo)[0]["sha256"] == sha256(stored)


@pytest.mark.parametrize("captured_at", [None, "future", "recent"])
def test_captured_at_source_device_or_upload(
    api: TestClient, tadmin: Engine, storage: MemoryStorage, captured_at: str | None
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    value: Any = captured_at
    if captured_at == "future":
        value = datetime.now(UTC) + timedelta(hours=2)
    body = upload(api, wo, make_jpeg(), captured_at=value).json()
    if captured_at == "recent":
        assert body["captured_at_source"] == "device"
    else:
        assert body["captured_at_source"] == "upload"
        assert body["captured_at"] == body["uploaded_at"]
    [row] = rows(tadmin, wo)
    assert row["captured_at_source"] == body["captured_at_source"]
    if captured_at != "recent":
        assert row["captured_at"] == row["created_at"]


def test_old_captured_at_is_kept(api: TestClient, tadmin: Engine, storage: MemoryStorage) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    old = datetime(2026, 1, 5, 10, 0, tzinfo=UTC)
    body = upload(api, wo, make_jpeg(), captured_at=old).json()
    assert body["captured_at_source"] == "device"
    assert datetime.fromisoformat(body["captured_at"]) == old


def test_captured_at_without_time_zone_is_a_validation_error(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    response = upload(api, wo, make_jpeg(), captured_at="2026-11-24T10:00:00")
    assert response.status_code == 422 and code_of(response) == "validation_error"
    assert rows(tadmin, wo) == [] and storage.objects == {}


def test_sha256_is_required_and_must_look_like_a_hash(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    missing = upload(api, wo, make_jpeg(), drop_sha=True)
    assert (missing.status_code, code_of(missing)) == (422, "validation_error")
    for bad in ("abc", "G" * 64, "A" * 64):
        response = upload(api, wo, make_jpeg(), sha=bad)
        assert (response.status_code, code_of(response)) == (422, "validation_error"), bad
    assert rows(tadmin, wo) == [] and storage.objects == {}


def test_hash_mismatch_is_422_and_stores_nothing(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    response = upload(api, wo, make_jpeg(), sha="0" * 64)
    assert (response.status_code, code_of(response)) == (422, "photo_hash_mismatch")
    assert rows(tadmin, wo) == [] and storage.objects == {} and photo_audits(tadmin, wo) == []


@pytest.mark.parametrize(
    "data",
    [
        b"",
        b"no soy una imagen",
        b"\x89PNG\r\n\x1a\n" + b"x" * 80,
        make_jpeg()[:-5],
        make_jpeg(1, 5000),
    ],
    ids=["vacio", "texto", "png", "truncado", "dimensiones"],
)
def test_invalid_image_is_422_and_stores_nothing(
    api: TestClient, tadmin: Engine, storage: MemoryStorage, data: bytes
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    response = upload(api, wo, data)
    assert (response.status_code, code_of(response)) == (422, "invalid_photo_image")
    assert set(response.json()["error"]) == {"code", "message", "request_id"}
    assert rows(tadmin, wo) == [] and storage.objects == {}


def test_exactly_512_kb_is_accepted_and_one_byte_more_is_413(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    assert upload(api, wo, make_jpeg(size=MAX_PHOTO_BYTES)).status_code == 201
    response = upload(api, wo, make_jpeg(size=MAX_PHOTO_BYTES + 1))
    assert (response.status_code, code_of(response)) == (413, "photo_too_large")
    assert len(rows(tadmin, wo)) == 1 and len(storage.objects) == 1


def test_a_huge_body_is_413_before_being_read(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    response = upload(api, wo, make_jpeg(size=3_000_000))
    assert (response.status_code, code_of(response)) == (413, "photo_too_large")
    assert set(response.json()["error"]) == {"code", "message", "request_id"}
    assert response.headers.get("x-request-id")
    assert rows(tadmin, wo) == [] and storage.objects == {}


def test_a_chunked_body_over_the_limit_is_413(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    boundary = "xBOUNDARYx"
    head = (
        f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="f.jpg"\r\n'
        "Content-Type: image/jpeg\r\n\r\n"
    ).encode()
    tail = f"\r\n--{boundary}--\r\n".encode()

    def stream() -> Iterator[bytes]:
        yield head
        for _ in range(40):
            yield b"\x07" * 50_000  # 2 MB sin Content-Length
        yield tail

    response = api.post(
        photos_url(wo),
        content=stream(),
        headers={**csrf(api), "Content-Type": f"multipart/form-data; boundary={boundary}"},
    )
    assert (response.status_code, code_of(response)) == (413, "photo_too_large")
    assert rows(tadmin, wo) == [] and storage.objects == {}


def test_missing_file_part_is_a_validation_error(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    response = api.post(photos_url(wo), data={"sha256": "a" * 64}, headers=csrf(api))
    assert (response.status_code, code_of(response)) == (422, "validation_error")


# ---- Reintento idempotente y tope de 10 --------------------------------------------------


def test_repeating_the_same_photo_returns_200_with_the_existing_one(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    data = make_jpeg()
    first = upload(api, wo, data)
    second = upload(api, wo, data)
    assert (first.status_code, second.status_code) == (201, 200)
    assert second.json() == first.json()
    assert len(rows(tadmin, wo)) == 1
    assert len(storage.put_calls) == 1 and len(storage.objects) == 1
    assert len(photo_audits(tadmin, wo)) == 1  # el reintento no audita otra subida


def test_same_clean_photo_sent_with_and_without_exif_is_the_same_photo(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    first = upload(api, wo, make_jpeg())
    second = upload(api, wo, make_jpeg(exif=True))  # tras limpiar, mismos bytes
    assert (first.status_code, second.status_code) == (201, 200)
    assert second.json()["id"] == first.json()["id"]
    assert len(rows(tadmin, wo)) == 1


def test_a_repeat_does_not_count_against_the_limit_of_ten(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    for n in range(MAX_PHOTOS):
        assert upload(api, wo, make_jpeg(seed=n)).status_code == 201
    repeat = upload(api, wo, make_jpeg(seed=0))
    assert repeat.status_code == 200
    over = upload(api, wo, make_jpeg(seed=99))
    assert (over.status_code, code_of(over)) == (409, "photo_limit_reached")
    assert len(rows(tadmin, wo)) == MAX_PHOTOS and len(storage.objects) == MAX_PHOTOS


def test_deleting_one_frees_a_slot(api: TestClient, tadmin: Engine, storage: MemoryStorage) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    ids = [upload(api, wo, make_jpeg(seed=n)).json()["id"] for n in range(MAX_PHOTOS)]
    assert api.delete(f"{photos_url(wo)}/{ids[0]}", headers=csrf(api)).status_code == 204
    assert upload(api, wo, make_jpeg(seed=77)).status_code == 201


def test_the_same_photo_in_another_work_order_is_accepted(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo1, tech = photo_wo(tadmin)
    wo2 = insert_work_order(tadmin, make_site(tadmin), status="in_progress", technician=tech["id"])
    as_user(api, tech)
    data = make_jpeg()
    first, second = upload(api, wo1, data), upload(api, wo2, data)
    assert (first.status_code, second.status_code) == (201, 201)
    assert first.json()["id"] != second.json()["id"]
    assert len(storage.objects) == 2
    assert key_of(wo1, first.json()["id"]) in storage.objects
    assert key_of(wo2, second.json()["id"]) in storage.objects


# ---- Bloqueo por la firma y desbloqueo por la subsanación --------------------------------


def test_after_signing_uploads_are_locked_and_the_lock_comes_before_the_idempotent_reply(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session], storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    data = make_jpeg()
    assert upload(api, wo, data).status_code == 201
    sign_work_order(tfactory, wo)
    new = upload(api, wo, make_jpeg(seed=5))
    assert (new.status_code, code_of(new)) == (409, "photos_locked")
    repeat = upload(api, wo, data)  # misma foto: el 409 va antes que el 200 idempotente
    assert (repeat.status_code, code_of(repeat)) == (409, "photos_locked")
    assert len(storage.objects) == 1


@pytest.mark.parametrize("blocks", ["ARRAY['measurements']", "ARRAY['observations','materials']"])
def test_other_unlocked_blocks_do_not_open_the_photos(
    api: TestClient,
    tadmin: Engine,
    tfactory: sessionmaker[Session],
    storage: MemoryStorage,
    blocks: str,
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    sign_work_order(tfactory, wo)
    set_unlocked(tadmin, wo, blocks)
    response = upload(api, wo, make_jpeg())
    assert (response.status_code, code_of(response)) == (409, "photos_locked")


def test_photos_block_reopens_uploads_and_audits_them(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session], storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    sign_work_order(tfactory, wo)
    set_unlocked(tadmin, wo, "ARRAY['photos']")
    response = upload(api, wo, make_jpeg(seed=3))
    assert response.status_code == 201, response.text
    assert [a["action_type"] for a in photo_audits(tadmin, wo)] == ["photo.upload"]


def test_unsigned_work_order_with_unlocked_blocks_is_not_locked(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    assert upload(api, wo, make_jpeg()).status_code == 201


# ---- Permisos, estado y aislamiento ------------------------------------------------------


def test_anonymous_is_401_and_missing_csrf_is_403(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    api.cookies.clear()
    assert upload(api, wo, make_jpeg(), headers={}).status_code == 401
    as_user(api, tech)
    no_csrf = upload(api, wo, make_jpeg(), headers={})
    assert (no_csrf.status_code, code_of(no_csrf)) == (403, "csrf_failed")
    assert rows(tadmin, wo) == []


def test_manager_other_technician_and_other_tenant_cannot_upload(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, _ = photo_wo(tadmin)
    as_user(api, new_user(tadmin, MANAGER))
    manager = upload(api, wo, make_jpeg())
    assert (manager.status_code, code_of(manager)) == (403, "forbidden")
    as_user(api, new_user(tadmin, TECH))
    other = upload(api, wo, make_jpeg())
    assert (other.status_code, code_of(other)) == (404, "work_order_not_found")
    as_user(api, new_user(tadmin, TECH, TENANT_B))
    foreign = upload(api, wo, make_jpeg())
    assert (foreign.status_code, code_of(foreign)) == (404, "work_order_not_found")
    assert rows(tadmin, wo) == [] and storage.objects == {}


@pytest.mark.parametrize(
    "status", ["pending", "assigned", "pending_approval", "completed", "cancelled"]
)
def test_only_in_progress_accepts_photos(
    api: TestClient, tadmin: Engine, storage: MemoryStorage, status: str
) -> None:
    wo, tech = photo_wo(tadmin, status=status)
    as_user(api, tech)
    response = upload(api, wo, make_jpeg())
    assert (response.status_code, code_of(response)) == (409, "work_order_not_editable")
    assert rows(tadmin, wo) == [] and storage.objects == {}


def test_unknown_work_order_is_404(api: TestClient, tadmin: Engine, storage: MemoryStorage) -> None:
    _, tech = photo_wo(tadmin)
    as_user(api, tech)
    response = upload(api, str(uuid.uuid4()), make_jpeg())
    assert (response.status_code, code_of(response)) == (404, "work_order_not_found")


# ---- Fallos del almacenamiento y del commit ----------------------------------------------


def test_storage_failure_on_upload_is_503_and_leaves_nothing(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    storage.fail_put = True
    response = upload(api, wo, make_jpeg())
    assert (response.status_code, code_of(response)) == (503, "storage_unavailable")
    assert rows(tadmin, wo) == [] and photo_audits(tadmin, wo) == []
    storage.fail_put = False
    assert upload(api, wo, make_jpeg()).status_code == 201  # el reintento funciona


@pytest.fixture
def failing_commit(tfactory: sessionmaker[Session], storage: MemoryStorage) -> Iterator[None]:
    """Hace fallar el commit que sigue a la subida del objeto (y solo ese)."""

    def boom(_session: Session) -> None:
        if storage.put_calls:
            raise RuntimeError("commit caído")

    event.listen(tfactory, "before_commit", boom)
    yield
    event.remove(tfactory, "before_commit", boom)


def test_commit_failure_after_upload_deletes_the_object(
    api: TestClient, tadmin: Engine, storage: MemoryStorage, failing_commit: None
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    response = upload(api, wo, make_jpeg())
    assert (response.status_code, code_of(response)) == (500, "internal_error")
    assert len(storage.put_calls) == 1 and len(storage.delete_calls) == 1
    assert storage.delete_calls == storage.put_calls
    assert storage.objects == {}
    assert rows(tadmin, wo) == [] and photo_audits(tadmin, wo) == []


def test_commit_failure_and_delete_failure_logs_an_orphan(
    api: TestClient,
    tadmin: Engine,
    storage: MemoryStorage,
    failing_commit: None,
    caplog: pytest.LogCaptureFixture,
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    storage.fail_delete = True
    with caplog.at_level(logging.WARNING, logger="aeris.evidence"):
        response = upload(api, wo, make_jpeg())
    assert response.status_code == 500
    assert len(storage.objects) == 1  # queda huérfano
    [orphan] = [
        r for r in caplog.records if r.name == "aeris.evidence" and "huérfano" in r.getMessage()
    ]
    assert orphan.__dict__["storage_key"] in storage.objects
    assert rows(tadmin, wo) == []


# ---- Listado y contenido -----------------------------------------------------------------


def test_list_orders_by_capture_time_and_is_visible_to_manager_and_owner(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    now = datetime.now(UTC)
    later = upload(api, wo, make_jpeg(seed=1), captured_at=now - timedelta(minutes=1)).json()
    earlier = upload(api, wo, make_jpeg(seed=2), captured_at=now - timedelta(hours=1)).json()
    owner = api.get(photos_url(wo))
    assert owner.status_code == 200
    assert [p["id"] for p in owner.json()] == [earlier["id"], later["id"]]
    assert owner.json()[0] == earlier
    as_user(api, new_user(tadmin, MANAGER))
    manager = api.get(photos_url(wo))
    assert manager.status_code == 200 and manager.json() == owner.json()


def test_list_of_an_empty_work_order_is_an_empty_list(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    assert api.get(photos_url(wo)).json() == []


def test_list_is_404_for_other_technician_and_other_tenant_and_401_anonymous(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    upload(api, wo, make_jpeg())
    as_user(api, new_user(tadmin, TECH))
    assert api.get(photos_url(wo)).status_code == 404
    as_user(api, new_user(tadmin, MANAGER, TENANT_B))
    assert api.get(photos_url(wo)).status_code == 404
    api.cookies.clear()
    assert api.get(photos_url(wo)).status_code == 401


def test_content_returns_the_stored_bytes_with_safe_headers(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    data = make_jpeg(exif=True)
    photo = upload(api, wo, data).json()
    url = f"{photos_url(wo)}/{photo['id']}/content"
    for user in (tech, new_user(tadmin, MANAGER)):
        as_user(api, user)
        response = api.get(url)
        assert response.status_code == 200
        assert response.content == make_jpeg()  # sin EXIF
        assert response.headers["content-type"] == "image/jpeg"
        assert response.headers["x-content-type-options"] == "nosniff"
        assert response.headers["cache-control"] == "private, no-store"
        assert response.headers["content-security-policy"] == "default-src 'none'"
        assert response.headers["content-disposition"] == "inline"


def test_content_is_404_for_unrelated_users_photos_and_unknown_ids(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    wo2 = insert_work_order(tadmin, make_site(tadmin), status="in_progress", technician=tech["id"])
    as_user(api, tech)
    photo = upload(api, wo, make_jpeg()).json()
    other_wo = api.get(f"{photos_url(wo2)}/{photo['id']}/content")  # foto de otra OT
    assert (other_wo.status_code, code_of(other_wo)) == (404, "photo_not_found")
    unknown = api.get(f"{photos_url(wo)}/{uuid.uuid4()}/content")
    assert (unknown.status_code, code_of(unknown)) == (404, "photo_not_found")
    as_user(api, new_user(tadmin, TECH))
    assert api.get(f"{photos_url(wo)}/{photo['id']}/content").status_code == 404
    as_user(api, new_user(tadmin, MANAGER, TENANT_B))
    foreign = api.get(f"{photos_url(wo)}/{photo['id']}/content")
    assert (foreign.status_code, code_of(foreign)) == (404, "work_order_not_found")


def test_content_with_a_non_uuid_id_is_a_validation_error(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    assert api.get(f"{photos_url(wo)}/no-es-un-uuid/content").status_code == 422
    assert api.get(f"{photos_url(wo)}/..%2f..%2fetc/content").status_code in (404, 422)


def test_storage_failure_or_missing_object_on_content_is_503(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    photo = upload(api, wo, make_jpeg()).json()
    url = f"{photos_url(wo)}/{photo['id']}/content"
    storage.fail_get = True
    failing = api.get(url)
    assert (failing.status_code, code_of(failing)) == (503, "storage_unavailable")
    storage.fail_get = False
    storage.objects.clear()
    missing = api.get(url)
    assert (missing.status_code, code_of(missing)) == (503, "storage_unavailable")


# ---- Borrado -----------------------------------------------------------------------------


def delete(api: TestClient, wo: str, photo_id: str) -> Any:
    return api.delete(f"{photos_url(wo)}/{photo_id}", headers=csrf(api))


def test_delete_removes_row_and_object_and_audits_the_removed_photo(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    captured = datetime.now(UTC) - timedelta(minutes=5)
    photo = upload(api, wo, make_jpeg(), captured_at=captured).json()
    response = delete(api, wo, photo["id"])
    assert response.status_code == 204 and response.content == b""
    assert rows(tadmin, wo) == [] and storage.objects == {}
    assert storage.delete_calls == [key_of(wo, photo["id"])]
    audits = photo_audits(tadmin, wo)
    assert [a["action_type"] for a in audits] == ["photo.upload", "photo.delete"]
    removed = audits[1]
    assert str(removed["user_id"]) == tech["id"] and str(removed["tenant_id"]) == TENANT_A
    assert removed["delta_payload"] == {
        "photo_id": photo["id"],
        "sha256": photo["sha256"],
        "size_bytes": photo["size_bytes"],
        "captured_at": photo["captured_at"],
        "captured_at_source": "device",
    }
    assert delete(api, wo, photo["id"]).status_code == 404  # ya no existe


def test_delete_is_committed_before_the_object_is_removed(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    photo = upload(api, wo, make_jpeg()).json()
    seen: list[int] = []
    original = storage.delete

    def spy(key: str) -> None:
        seen.append(len(rows(tadmin, wo)))  # filas visibles desde otra conexión al borrar el objeto
        original(key)

    storage.delete = spy  # type: ignore[method-assign]
    assert delete(api, wo, photo["id"]).status_code == 204
    assert seen == [0]


def test_object_delete_failure_still_returns_204_and_logs_an_orphan(
    api: TestClient, tadmin: Engine, storage: MemoryStorage, caplog: pytest.LogCaptureFixture
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    photo = upload(api, wo, make_jpeg()).json()
    storage.fail_delete = True
    with caplog.at_level(logging.WARNING, logger="aeris.evidence"):
        response = delete(api, wo, photo["id"])
    assert response.status_code == 204
    assert rows(tadmin, wo) == []  # la fila ya se borró y confirmó
    assert key_of(wo, photo["id"]) in storage.objects  # el objeto quedó huérfano
    [orphan] = [
        r for r in caplog.records if r.name == "aeris.evidence" and "huérfano" in r.getMessage()
    ]
    assert orphan.__dict__["storage_key"] == key_of(wo, photo["id"])
    assert [a["action_type"] for a in photo_audits(tadmin, wo)] == ["photo.upload", "photo.delete"]


def test_delete_after_signing_is_locked_unless_photos_are_open(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session], storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    photo = upload(api, wo, make_jpeg()).json()
    sign_work_order(tfactory, wo)
    locked = delete(api, wo, photo["id"])
    assert (locked.status_code, code_of(locked)) == (409, "photos_locked")
    assert len(rows(tadmin, wo)) >= 1 and key_of(wo, photo["id"]) in storage.objects
    set_unlocked(tadmin, wo, "ARRAY['photos']")
    assert delete(api, wo, photo["id"]).status_code == 204
    assert photo_audits(tadmin, wo)[-1]["action_type"] == "photo.delete"


def test_delete_permissions_state_and_isolation(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    as_user(api, tech)
    photo = upload(api, wo, make_jpeg()).json()
    as_user(api, new_user(tadmin, MANAGER))
    forbidden = delete(api, wo, photo["id"])
    assert (forbidden.status_code, code_of(forbidden)) == (403, "forbidden")
    as_user(api, new_user(tadmin, TECH))
    assert delete(api, wo, photo["id"]).status_code == 404
    as_user(api, new_user(tadmin, TECH, TENANT_B))
    assert delete(api, wo, photo["id"]).status_code == 404
    api.cookies.clear()
    assert delete(api, wo, photo["id"]).status_code == 401
    as_user(api, tech)
    assert api.delete(f"{photos_url(wo)}/{photo['id']}").status_code == 403  # sin CSRF
    with tadmin.begin() as conn:
        conn.execute(
            text("UPDATE work_order SET status = 'pending_approval' WHERE id = :i"), {"i": wo}
        )
    stale = delete(api, wo, photo["id"])
    assert (stale.status_code, code_of(stale)) == (409, "work_order_not_editable")
    assert work_order_row(tadmin, wo)["status"] == "pending_approval"
    assert len(rows(tadmin, wo)) == 1 and len(storage.objects) == 1


def test_delete_of_a_photo_of_another_work_order_is_404(
    api: TestClient, tadmin: Engine, storage: MemoryStorage
) -> None:
    wo, tech = photo_wo(tadmin)
    wo2 = insert_work_order(tadmin, make_site(tadmin), status="in_progress", technician=tech["id"])
    as_user(api, tech)
    photo = upload(api, wo, make_jpeg()).json()
    response = delete(api, wo2, photo["id"])
    assert (response.status_code, code_of(response)) == (404, "photo_not_found")
    assert len(rows(tadmin, wo)) == 1


def test_openapi_documents_the_photo_endpoints(api: TestClient) -> None:
    spec = api.get("/openapi.json").json()
    base = "/api/v1/work-orders/{work_order_id}/photos"
    assert set(spec["paths"][base]) == {"get", "post"}
    assert set(spec["paths"][f"{base}/{{photo_id}}"]) == {"delete"}
    assert set(spec["paths"][f"{base}/{{photo_id}}/content"]) == {"get"}
    post = spec["paths"][base]["post"]["responses"]
    assert {"200", "201", "401", "403", "404", "409", "413", "422", "503"} <= set(post)
    assert "multipart/form-data" in spec["paths"][base]["post"]["requestBody"]["content"]
    assert (
        "image/jpeg"
        in spec["paths"][f"{base}/{{photo_id}}/content"]["get"]["responses"]["200"]["content"]
    )
