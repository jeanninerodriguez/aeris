"""Configuración solo por variables de entorno, con valores por defecto para el contenedor."""

import os
from pathlib import Path

ROOT = Path(os.environ.get("PROTO_ROOT", Path(__file__).resolve().parent.parent)).resolve()
OUT_DIR = Path(os.environ.get("PDF_OUT_DIR", ROOT / "out")).resolve()
PHOTO_COUNTS = [int(n) for n in os.environ.get("PDF_PHOTO_COUNTS", "0,12,20,40").split(",")]
REPEATS = int(os.environ.get("PDF_REPEATS", "2"))
TARGET_SECONDS = float(os.environ.get("PDF_TARGET_SECONDS", "30"))
TARGET_TEST_PHOTOS = int(os.environ.get("PDF_TARGET_PHOTOS", "20"))
PHOTO_TARGET_KB = int(os.environ.get("PDF_PHOTO_TARGET_KB", "300"))
PHOTO_LONG_SIDE = int(os.environ.get("PDF_PHOTO_LONG_SIDE", "1600"))
