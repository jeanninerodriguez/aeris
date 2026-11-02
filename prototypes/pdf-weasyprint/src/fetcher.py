"""url_fetcher restringido: solo archivos locales bajo la carpeta del prototipo, sin red."""

from pathlib import Path
from urllib.parse import unquote, urlsplit
from urllib.request import url2pathname

from weasyprint.urls import FatalURLFetchingError, URLFetcher


class LocalOnlyFetcher(URLFetcher):
    """Rechaza (y detiene el render) todo lo que no sea file:// dentro de `root`."""

    def __init__(self, root: Path) -> None:
        super().__init__(allowed_protocols=("file",), allow_redirects=False, fail_on_errors=True)
        self._root = root.resolve()

    def fetch(self, url, headers=None):  # type: ignore[no-untyped-def]
        parts = urlsplit(url)
        if parts.scheme != "file" or parts.netloc not in ("", "localhost"):
            raise FatalURLFetchingError(f"Recurso no permitido (solo archivos locales): {url[:80]}")
        path = Path(url2pathname(unquote(parts.path))).resolve()  # resolve() sigue enlaces simbólicos
        if not path.is_relative_to(self._root):
            raise FatalURLFetchingError(f"Fuera de la carpeta del prototipo: {path}")
        return super().fetch(path.as_uri(), headers)
