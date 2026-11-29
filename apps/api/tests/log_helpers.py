"""Captura de los logs de la API para los tests de privacidad (solo funciones y un filtro)."""

import io
import logging
from collections.abc import Iterator
from contextlib import contextmanager

from aeris.logging import JsonFormatter


class _ApiLogsOnly(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        # httpx es el cliente del test (registra su propia URL); no forma parte de la API.
        return not record.name.startswith(("httpx", "httpcore"))


@contextmanager
def capture_api_logs() -> Iterator[io.StringIO]:
    """Recoge en JSON, desde DEBUG, todo lo que registra la API mientras dura el bloque."""
    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    handler.setFormatter(JsonFormatter())
    handler.addFilter(_ApiLogsOnly())
    root = logging.getLogger()
    level = root.level
    root.addHandler(handler)
    root.setLevel(logging.DEBUG)
    try:
        yield stream
    finally:
        root.removeHandler(handler)
        root.setLevel(level)
