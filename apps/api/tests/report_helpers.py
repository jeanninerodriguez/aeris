"""Datos ficticios y utilidades de los tests del informe PDF (S8 paso 4). Solo funciones."""

import io
import re
import uuid
from dataclasses import replace
from datetime import UTC, date, datetime
from decimal import Decimal
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw
from pypdf import PdfReader

from aeris.reports.model import (
    ChecklistLine,
    CompanyData,
    CustomerData,
    EquipmentData,
    InstallationData,
    MeasurementLine,
    PhotoData,
    ReportData,
    ReportImages,
    SignatureData,
)

ASSETS = Path(__file__).resolve().parent.parent / "assets"
SNAPSHOT_HASH = "ab12cd34" * 8
PHOTO_IDS = tuple(uuid.UUID(int=n) for n in (0xA1, 0xA2, 0xA3))
DRIFT_NOTICE = (
    "Este parte tiene cambios posteriores a la firma del cliente. "
    "Constan en el registro de auditoría."
)
UNAVAILABLE = "Imagen no disponible"
# #F97316 en RGB 0-1: solo lo lleva el logo; la plantilla no usa naranja.
LOGO_ORANGE = (0.98, 0.45, 0.09)


def jpeg(color: tuple[int, int, int] = (200, 120, 40), size: tuple[int, int] = (800, 600)) -> bytes:
    out = io.BytesIO()
    Image.new("RGB", size, color).save(out, "JPEG")
    return out.getvalue()


def signature_png() -> bytes:
    image = Image.new("RGB", (300, 100), "white")
    ImageDraw.Draw(image).line([(10, 50), (290, 60)], fill="black", width=4)
    out = io.BytesIO()
    image.save(out, "PNG")
    return out.getvalue()


def sample_data(**changes: Any) -> ReportData:
    data = ReportData(
        work_order_id=uuid.UUID("12345678-1234-5678-1234-567812345678"),
        work_order_type="preventive",
        scheduled_date=date(2026, 11, 24),
        started_at=datetime(2026, 11, 24, 9, 0, tzinfo=UTC),
        submitted_at=datetime(2026, 11, 24, 11, 30, tzinfo=UTC),
        company=CompanyData(name="Climas del Sur S.L.", tax_id="B00000000"),
        customer=CustomerData(
            name="Comunidad Ficticia 12", tax_id="H11111111", contact_name="Marta Ejemplo"
        ),
        installation=InstallationData(
            name="Edificio Sol",
            address_line="Calle Falsa 123",
            postal_code="41001",
            city="Sevilla",
        ),
        equipment=(
            EquipmentData(
                typology="wall_split",
                brand="MarcaUno",
                model="ModeloX",
                serial_number="SN-0001",
                location="Salón",
            ),
            EquipmentData(
                typology="cassette",
                brand="MarcaDos",
                model="ModeloY",
                serial_number=None,
                location=None,
            ),
        ),
        technician_name="Luis Técnico",
        checklist=(
            ChecklistLine("Filtros de aire", "ok", None),
            ChecklistLine("Bomba de condensados", "na", None),
            ChecklistLine(
                "Aislamiento de tuberías", "incident", "Aislante deteriorado en el patio"
            ),
        ),
        measurements=(
            MeasurementLine("supply_air_temp_c", Decimal("12.50")),
            MeasurementLine("return_air_temp_c", Decimal("24.00")),
            MeasurementLine("air_speed_ms", None),
        ),
        photos=tuple(
            PhotoData(pid, datetime(2026, 11, 24, 10, 15 + n, tzinfo=UTC), f"{n:02x}" * 32)
            for n, pid in enumerate(PHOTO_IDS)
        ),
        signature=SignatureData(
            signer_name="Ana Cliente",
            signer_role="Presidenta de la comunidad",
            signed_at=datetime(2026, 11, 24, 22, 30, tzinfo=UTC),
            snapshot_sha256=SNAPSHOT_HASH,
        ),
        approver_name="Gema Gerente",
        approved_at=datetime(2026, 11, 25, 8, 5, tzinfo=UTC),
        changed_after_signature=False,
    )
    return replace(data, **changes)


def sample_images(*, photos: int | None = None, signature: bool = True) -> ReportImages:
    ids = PHOTO_IDS if photos is None else PHOTO_IDS[:photos]
    return ReportImages(
        photos={pid: jpeg((40 * (n + 1), 90, 160)) for n, pid in enumerate(ids)},
        signature=signature_png() if signature else None,
    )


def pdf_pages(pdf: bytes) -> list[str]:
    """Texto de cada página con los espacios normalizados."""
    reader = PdfReader(io.BytesIO(pdf))
    return [" ".join((page.extract_text() or "").split()) for page in reader.pages]


def pdf_text(pdf: bytes) -> str:
    return " ".join(pdf_pages(pdf))


def pdf_image_count(pdf: bytes) -> int:
    """Imágenes distintas del PDF. WeasyPrint comparte los recursos entre páginas (cada página los
    lista todos) y deduplica los bytes idénticos: se cuentan objetos, no apariciones."""
    reader = PdfReader(io.BytesIO(pdf))
    return len({im.indirect_reference.idnum for page in reader.pages for im in page.images})


FORBIDDEN = re.compile(
    r"firma digital|legal|cumpl|\brite\b|autom[aá]tic|certificad|validez", re.IGNORECASE
)
