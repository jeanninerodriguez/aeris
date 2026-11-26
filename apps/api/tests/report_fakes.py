"""Almacenamiento y renderizador falsos por defecto en los tests HTTP (approve genera el informe).

Los tests de approve que no miran el informe crean filas de `wo_photo` sin objeto: este
almacenamiento devuelve bytes vacíos para una clave desconocida (el informe llevaría «Imagen no
disponible») y el renderizador no usa WeasyPrint. Quien prueba fotos o informe pone los suyos.
"""

from aeris.reports.model import ReportData, ReportImages
from tests.photo_helpers import MemoryStorage


class LenientStorage(MemoryStorage):
    def get(self, key: str) -> bytes:
        return self.objects.get(key, b"")


def fake_renderer(data: ReportData, images: ReportImages) -> bytes:
    return b"%PDF-falso"
