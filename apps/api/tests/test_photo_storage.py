"""Almacenamiento de objetos: el cliente S3 envuelto en `S3Storage` y el falso de los tests.

La integración con Garage es opcional: solo corre con AERIS_TEST_GARAGE=1 y el contenedor de
desarrollo en marcha (escribe y borra un objeto en el bucket de desarrollo con un prefijo de test).
"""

import io
import os
import uuid
from typing import Any

import pytest
from botocore.exceptions import BotoCoreError, ClientError

from aeris.config import Settings
from aeris.evidence.storage import S3Storage, StorageError, build_s3_storage
from tests.photo_helpers import MemoryStorage

BUCKET = "bucket-de-prueba"


class FakeS3Client:
    """Lo mínimo del cliente de boto3 que usa S3Storage."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, dict[str, Any]]] = []
        self.error: Exception | None = None
        self.body = b""

    def put_object(self, **kwargs: Any) -> dict[str, Any]:
        self.calls.append(("put_object", kwargs))
        if self.error:
            raise self.error
        self.body = kwargs["Body"]
        return {}

    def get_object(self, **kwargs: Any) -> dict[str, Any]:
        self.calls.append(("get_object", kwargs))
        if self.error:
            raise self.error
        return {"Body": io.BytesIO(self.body)}

    def delete_object(self, **kwargs: Any) -> dict[str, Any]:
        self.calls.append(("delete_object", kwargs))
        if self.error:
            raise self.error
        return {}


def client_error(code: str) -> ClientError:
    return ClientError({"Error": {"Code": code, "Message": "secreto interno"}}, "Op")


def test_put_get_delete_use_the_bucket_and_the_key() -> None:
    fake = FakeS3Client()
    storage = S3Storage(fake, BUCKET)
    storage.put("t/k.jpg", b"abc", "image/jpeg")
    assert storage.get("t/k.jpg") == b"abc"
    storage.delete("t/k.jpg")
    assert fake.calls[0] == (
        "put_object",
        {"Bucket": BUCKET, "Key": "t/k.jpg", "Body": b"abc", "ContentType": "image/jpeg"},
    )
    assert fake.calls[1] == ("get_object", {"Bucket": BUCKET, "Key": "t/k.jpg"})
    assert fake.calls[2] == ("delete_object", {"Bucket": BUCKET, "Key": "t/k.jpg"})


@pytest.mark.parametrize(
    "error", [client_error("NoSuchKey"), client_error("AccessDenied"), BotoCoreError()]
)
@pytest.mark.parametrize("operation", ["put", "get", "delete"])
def test_every_client_failure_becomes_a_storage_error_without_details(
    operation: str, error: Exception
) -> None:
    fake = FakeS3Client()
    fake.error = error
    storage = S3Storage(fake, BUCKET)
    with pytest.raises(StorageError) as exc:
        if operation == "put":
            storage.put("t/k.jpg", b"abc", "image/jpeg")
        elif operation == "get":
            storage.get("t/k.jpg")
        else:
            storage.delete("t/k.jpg")
    assert "secreto interno" not in str(exc.value)


def test_unconfigured_storage_fails_on_use_not_on_import() -> None:
    settings = Settings(_env_file=None, s3_endpoint_url="", s3_bucket="")  # type: ignore[call-arg]
    storage = build_s3_storage(settings)
    with pytest.raises(StorageError):
        storage.put("t/k.jpg", b"abc", "image/jpeg")


def test_memory_storage_behaves_like_the_interface() -> None:
    memory = MemoryStorage()
    memory.put("k", b"x", "image/jpeg")
    assert memory.get("k") == b"x"
    memory.delete("k")
    memory.delete("k")  # borrar lo que no existe no falla
    with pytest.raises(StorageError):
        memory.get("k")
    memory.fail_put = True
    with pytest.raises(StorageError):
        memory.put("k", b"x", "image/jpeg")


@pytest.mark.skipif(
    os.environ.get("AERIS_TEST_GARAGE") != "1", reason="solo con AERIS_TEST_GARAGE=1"
)
def test_garage_integration_roundtrip() -> None:
    settings = Settings()
    storage = build_s3_storage(settings)
    key = f"{uuid.uuid4()}/tests/{uuid.uuid4()}.jpg"
    storage.put(key, b"\xff\xd8prueba\xff\xd9", "image/jpeg")
    try:
        assert storage.get(key) == b"\xff\xd8prueba\xff\xd9"
    finally:
        storage.delete(key)
    with pytest.raises(StorageError):
        storage.get(key)
