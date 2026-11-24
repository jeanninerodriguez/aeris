"""`url_fetcher` cerrado del informe PDF (ADR 0003): sin red y solo archivos bajo una carpeta."""

from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlsplit
from urllib.request import url2pathname

from weasyprint.urls import FatalURLFetchingError, URLFetcher


class LocalOnlyFetcher(URLFetcher):  # type: ignore[misc]
    """Rechaza (y detiene el render) todo lo que no sea `file://` dentro de `root`."""

    def __init__(self, root: Path) -> None:
        super().__init__(allowed_protocols=("file",), allow_redirects=False, fail_on_errors=True)
        self._root = root.resolve()

    def fetch(self, url: str, headers: Any = None) -> Any:
        parts = urlsplit(url)
        if parts.scheme != "file" or parts.netloc not in ("", "localhost"):
            raise FatalURLFetchingError("Recurso no permitido (solo archivos locales)")
        path = Path(url2pathname(unquote(parts.path))).resolve()  # sigue enlaces simbólicos
        if not path.is_relative_to(self._root):
            raise FatalURLFetchingError("Recurso fuera de la carpeta permitida")
        return super().fetch(path.as_uri(), headers)
