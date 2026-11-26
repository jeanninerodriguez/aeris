"""Renderizado del Informe de intervención: `ReportData` + imágenes -> bytes de PDF.

Sin BD ni red. Plantillas Jinja2 con autoescape activado y variables obligatorias (una clave de
catálogo que falta rompe el render en vez de salir en blanco). WeasyPrint recibe un `url_fetcher`
cerrado (`ReportFetcher`): solo las imágenes ya recodificadas, que viajan por `aeris-img:`, y las
fuentes de marca. Fechas en Europe/Madrid y medidas con coma decimal.
"""

from datetime import date, datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from jinja2 import Environment, FileSystemLoader, StrictUndefined
from weasyprint import CSS, HTML
from weasyprint.text.fonts import FontConfiguration

from aeris.common.formatting import measurement_text
from aeris.config import get_settings
from aeris.reports import catalog
from aeris.reports.fetcher import IMAGE_SCHEME, ReportFetcher
from aeris.reports.model import ReportData, ReportImages, report_number

LANGUAGE = "es"
MADRID = ZoneInfo("Europe/Madrid")
# Copia exacta del logo A de `packages/tokens/assets`; la imagen de la API no incluye ese paquete.
LOGO_FILE = Path("logo") / "Aeris_logo_A_horizontal.svg"
_TEMPLATES = Path(__file__).parent / "templates"

# Paleta del Manual de marca v1.3 (mismos valores que `packages/tokens/tokens.json`, tema claro).
COLORS = {
    "hielo": "#F8FAFC",
    "carbon": "#1E293B",
    "blanco": "#FFFFFF",
    "brand-cian": "#0284C7",
    "azul-profundo": "#0369A1",
    "gris-pizarra": "#475569",
    "line": "#E2E8F0",
    "estado-ok": "#047857",
    "estado-ok-fondo": "#D1FAE5",
    "estado-aviso": "#92400E",
    "estado-aviso-fondo": "#FEF3C7",
    "estado-neutro": "#475569",
    "estado-neutro-fondo": "#F1F5F9",
}
_RESULT_CSS = {"ok": "ok", "incident": "alert", "na": "na"}
_MEASUREMENT_UNITS = {
    "supply_air_temp_c": "unit_celsius",
    "return_air_temp_c": "unit_celsius",
    "air_speed_ms": "unit_ms",
}


def _environment() -> Environment:
    return Environment(
        loader=FileSystemLoader(_TEMPLATES),
        autoescape=True,
        undefined=StrictUndefined,
        keep_trailing_newline=True,
    )


def _moment(value: datetime) -> str:
    return value.astimezone(MADRID).strftime("%d/%m/%Y %H:%M")


def _day(value: date) -> str:
    return value.strftime("%d/%m/%Y")


def build_view(data: ReportData, images: ReportImages, t: dict[str, str]) -> dict[str, Any]:
    """Valores ya formateados para la plantilla. Nada de lógica de presentación en el HTML."""
    dash = t["dash"]

    def text(value: str | None) -> str:
        return value if value else dash

    def when(value: datetime | None) -> str:
        return _moment(value) if value is not None else dash

    locality = " ".join(p for p in (data.installation.postal_code, data.installation.city) if p)
    measurements = []
    for line in data.measurements:
        if line.value is None:
            shown = t["not_measured"]
        else:
            number = (measurement_text(line.value) or "").replace(".", ",")
            shown = f"{number} {t[_MEASUREMENT_UNITS[line.code]]}"
        measurements.append({"label": t[f"meas_{line.code}"], "value": shown})
    return {
        "wo_short": report_number(data.work_order_id),
        "company": {"name": data.company.name, "tax_id": data.company.tax_id},
        "customer": {
            "name": data.customer.name,
            "tax_id": text(data.customer.tax_id),
            "contact": text(data.customer.contact_name),
        },
        "installation": {
            "name": data.installation.name,
            "address": data.installation.address_line,
            "locality": text(locality),
        },
        "work_order": {
            "type": t[f"type_{data.work_order_type}"],
            "technician": data.technician_name,
            "scheduled": _day(data.scheduled_date) if data.scheduled_date else dash,
            "started": when(data.started_at),
            "submitted": when(data.submitted_at),
        },
        "equipment": [
            {
                "typology": t[f"typology_{item.typology}"],
                "make_model": text(" ".join(p for p in (item.brand, item.model) if p)),
                "serial": text(item.serial_number),
                "location": text(item.location),
            }
            for item in data.equipment
        ],
        "checklist": [
            {
                "label": line.label,
                "result": t[f"result_{line.result}"],
                "css": _RESULT_CSS[line.result],
                "observation": line.observation,
            }
            for line in data.checklist
        ],
        "measurements": measurements,
        "photos": [
            {
                "captured": _moment(photo.captured_at),
                "image": f"{IMAGE_SCHEME}:photo-{photo.id}"
                if images.photos.get(photo.id)
                else None,
            }
            for photo in data.photos
        ],
        "changed_after_signature": data.changed_after_signature,
        "signature": {
            "name": data.signature.signer_name,
            "role": data.signature.signer_role,
            "signed_at": _moment(data.signature.signed_at),
            "hash": data.signature.snapshot_sha256,
            "image": f"{IMAGE_SCHEME}:signature" if images.signature else None,
        },
        "approval": {"name": data.approver_name, "at": _moment(data.approved_at)},
    }


def _fetchable_images(data: ReportData, images: ReportImages) -> dict[str, tuple[bytes, str]]:
    found = {
        f"photo-{photo.id}": (blob, "image/jpeg")
        for photo in data.photos
        if (blob := images.photos.get(photo.id))
    }
    if images.signature:
        found["signature"] = (images.signature, "image/png")
    return found


def render_pdf(data: ReportData, images: ReportImages, *, assets_dir: Path | None = None) -> bytes:
    assets_root = assets_dir or Path(get_settings().report_assets_dir)
    fonts_root = assets_root / "fonts"
    t = catalog.load(LANGUAGE)
    env = _environment()
    logo = ((assets_root / LOGO_FILE).read_bytes(), "image/svg+xml")
    fetcher = ReportFetcher(fonts_root, {**_fetchable_images(data, images), "logo": logo})
    font_config = FontConfiguration()  # sin él WeasyPrint ignora las @font-face
    html = env.get_template("report.html.j2").render(
        t=t, v=build_view(data, images, t), logo=f"{IMAGE_SCHEME}:logo"
    )
    css = env.get_template("report.css.j2").render(
        t=t,
        colors=COLORS,
        footer_hash=data.signature.snapshot_sha256,
        fonts={
            "montserrat": (fonts_root / "Montserrat[wght].ttf").resolve().as_uri(),
            "inter": (fonts_root / "Inter[opsz,wght].ttf").resolve().as_uri(),
        },
    )
    pdf: bytes = HTML(string=html, url_fetcher=fetcher).write_pdf(
        stylesheets=[CSS(string=css, url_fetcher=fetcher, font_config=font_config)],
        font_config=font_config,
    )
    return pdf
