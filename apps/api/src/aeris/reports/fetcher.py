"""`url_fetcher` cerrado del informe PDF (ADR 0003): sin red, sin `data:` y sin salir de la carpeta.

Solo dos cosas se pueden cargar durante el render:
- `aeris-img:<nombre>`: una imagen que el servidor ya tiene en memoria (fotos y firma ya
  recodificadas, y el logo de Aeris leído de `assets/logo`);
- archivos de la carpeta de fuentes (`assets/fonts`), comprobando la ruta YA resuelta: ni `../`, ni
  `%2e%2e`, ni un enlace simbólico pueden sacar de la carpeta.
Todo lo demás lanza `FatalURLFetchingError`, que detiene el render.
"""

from collections.abc import Mapping
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlsplit
from urllib.request import url2pathname

from weasyprint.urls import FatalURLFetchingError, URLFetcher, URLFetcherResponse

IMAGE_SCHEME = "aeris-img"


class ReportFetcher(URLFetcher):  # type: ignore[misc]
    def __init__(
        self, fonts_root: Path, images: Mapping[str, tuple[bytes, str]] | None = None
    ) -> None:
        super().__init__(allowed_protocols=("file",), allow_redirects=False, fail_on_errors=True)
        self._root = fonts_root.resolve()
        self._images = dict(images or {})

    def fetch(self, url: str, headers: Any = None) -> Any:
        parts = urlsplit(url)
        if parts.scheme == IMAGE_SCHEME:
            return self._image(parts.path)
        if parts.scheme == "file" and parts.netloc in ("", "localhost"):
            return self._font(parts.path)
        raise FatalURLFetchingError("Recurso no permitido")

    def _image(self, name: str) -> URLFetcherResponse:
        found = self._images.get(name)
        if found is None:
            raise FatalURLFetchingError("Imagen no permitida")
        data, mime_type = found
        return URLFetcherResponse(f"{IMAGE_SCHEME}:{name}", data, {"Content-Type": mime_type})

    def _font(self, raw_path: str) -> Any:
        path = Path(url2pathname(unquote(raw_path))).resolve()  # resuelve «..» y enlaces
        if not path.is_relative_to(self._root) or not path.is_file():
            raise FatalURLFetchingError("Archivo fuera de la carpeta de fuentes")
        return super().fetch(path.as_uri(), None)
