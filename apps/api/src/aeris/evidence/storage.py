"""Almacenamiento de objetos: interfaz `Storage` y su implementación S3 (boto3).

Es el único módulo que importa boto3. El resto del código habla con `Storage`, que en los tests se
sustituye por un almacenamiento en memoria. Garage en local y el proveedor en producción se
distinguen solo por entorno (`S3_ENDPOINT_URL`, regla 12). Cualquier fallo del cliente se convierte
en `StorageError` sin detalles: lo que diga el servicio de almacenamiento no sale de aquí.
"""

from functools import lru_cache
from typing import Any, Protocol

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from aeris.config import Settings, get_settings


class StorageError(Exception):
    """El almacenamiento no pudo completar la operación (o no está configurado)."""


class Storage(Protocol):
    def put(self, key: str, data: bytes, content_type: str) -> None: ...

    def get(self, key: str) -> bytes: ...

    def delete(self, key: str) -> None:
        """Borra el objeto; si no existe no es un error."""


class S3Storage:
    """Objetos en un bucket S3. `client` es un cliente de boto3 (inyectable para probar)."""

    def __init__(self, client: Any, bucket: str) -> None:
        self._client = client
        self._bucket = bucket

    def put(self, key: str, data: bytes, content_type: str) -> None:
        try:
            self._client.put_object(
                Bucket=self._bucket, Key=key, Body=data, ContentType=content_type
            )
        except (ClientError, BotoCoreError):
            raise StorageError("put") from None

    def get(self, key: str) -> bytes:
        try:
            response = self._client.get_object(Bucket=self._bucket, Key=key)
            body: bytes = response["Body"].read()
        except (ClientError, BotoCoreError):
            raise StorageError("get") from None
        return body

    def delete(self, key: str) -> None:
        try:
            self._client.delete_object(Bucket=self._bucket, Key=key)
        except (ClientError, BotoCoreError):
            raise StorageError("delete") from None


class _Unconfigured:
    """Almacenamiento sin configurar: toda operación falla con StorageError."""

    def put(self, key: str, data: bytes, content_type: str) -> None:
        raise StorageError("unconfigured")

    def get(self, key: str) -> bytes:
        raise StorageError("unconfigured")

    def delete(self, key: str) -> None:
        raise StorageError("unconfigured")


def build_s3_storage(settings: Settings) -> Storage:
    """Almacenamiento S3 desde la configuración; sin URL o bucket, uno que siempre falla."""
    if not settings.s3_endpoint_url or not settings.s3_bucket:
        return _Unconfigured()
    client = boto3.client(
        "s3",
        endpoint_url=settings.s3_endpoint_url,
        region_name=settings.s3_region,
        aws_access_key_id=settings.s3_access_key_id.get_secret_value(),
        aws_secret_access_key=settings.s3_secret_access_key.get_secret_value(),
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "path"},  # Garage y los S3 locales no usan subdominios
            connect_timeout=3,
            read_timeout=10,
            retries={"max_attempts": 2},
        ),
    )
    return S3Storage(client, settings.s3_bucket)


@lru_cache
def _default_storage() -> Storage:
    return build_s3_storage(get_settings())


def get_storage() -> Storage:
    """Dependencia de FastAPI; los tests la sustituyen con `dependency_overrides`."""
    return _default_storage()
