"""Plantilla Jinja2 (autoescape) + WeasyPrint con url_fetcher restringido."""

import json
import time
from pathlib import Path

from jinja2 import Environment, FileSystemLoader, StrictUndefined
from pypdf import PdfReader
from weasyprint import CSS, HTML
from weasyprint.text.fonts import FontConfiguration

import config
import data
from fetcher import LocalOnlyFetcher

_ENV = Environment(
    loader=FileSystemLoader(config.ROOT / "templates"),
    autoescape=True,  # también para el CSS: solo recibe valores de tokens y rutas
    undefined=StrictUndefined,
)


def _colors() -> dict[str, str]:
    """Colores de packages/tokens (copia de tokens.json en assets/), tema claro."""
    tokens = json.loads((config.ROOT / "assets" / "tokens.json").read_text(encoding="utf-8"))
    return {**tokens["brand"], **tokens["themes"]["light"]}


def embedded_fonts(pdf_path: Path) -> list[tuple[str, bool]]:
    """(nombre, embebida) de cada fuente que usan las páginas del PDF."""
    found: dict[str, bool] = {}
    for page in PdfReader(pdf_path).pages:
        fonts = (page.get("/Resources") or {}).get("/Font") or {}
        for ref in fonts.values():
            font = ref.get_object()
            base = str(font.get("/BaseFont", "?"))
            target = font["/DescendantFonts"][0].get_object() if "/DescendantFonts" in font else font
            desc = target.get("/FontDescriptor")
            desc = desc.get_object() if desc is not None else {}
            found[base] = any(k in desc for k in ("/FontFile", "/FontFile2", "/FontFile3"))
    return sorted(found.items())


def build_pdf(photo_count: int, pdf_path: Path) -> dict[str, float | int]:
    """Genera el informe con `photo_count` fotos y devuelve tiempos (s), páginas y tamaño."""
    out = config.OUT_DIR
    out.mkdir(parents=True, exist_ok=True)
    photos = data.photo_captions(
        data.ensure_photos(out, photo_count, config.PHOTO_LONG_SIDE, config.PHOTO_TARGET_KB)
    )
    signature = out / "signature.png"
    if not signature.exists():
        data.make_signature_png(signature)
    logo = config.ROOT / "assets" / "logo-a.svg"

    fetcher = LocalOnlyFetcher(config.ROOT)
    base_url = config.ROOT.as_uri() + "/"
    labels = json.loads((config.ROOT / "assets" / "labels.es.json").read_text(encoding="utf-8"))

    font_config = FontConfiguration()  # sin él, WeasyPrint ignora las @font-face
    t0 = time.perf_counter()
    css_text = _ENV.get_template("informe.css.j2").render(
        colors=_colors(),
        labels=labels,
        part_hash=data.PART_HASH,
        fonts={
            "montserrat": (config.ROOT / "fonts" / "Montserrat[wght].ttf").as_uri(),
            "inter": (config.ROOT / "fonts" / "Inter[opsz,wght].ttf").as_uri(),
        },
    )
    html_text = _ENV.get_template("informe.html.j2").render(
        labels=labels,
        header=data.HEADER,
        customer=data.CUSTOMER,
        installation=data.INSTALLATION,
        equipment=data.EQUIPMENT,
        measurements=data.MEASUREMENTS,
        checklist=data.CHECKLIST,
        observations=data.observations(),
        signature_url=signature.resolve().as_uri(),
        logo_url=logo.resolve().as_uri() if logo.exists() else None,
        photos=photos,
    )
    t1 = time.perf_counter()
    document = HTML(string=html_text, base_url=base_url, url_fetcher=fetcher).render(
        stylesheets=[CSS(string=css_text, base_url=base_url, url_fetcher=fetcher,
                         font_config=font_config)],
        font_config=font_config,
    )
    t2 = time.perf_counter()
    document.write_pdf(pdf_path)
    t3 = time.perf_counter()
    return {
        "jinja_s": t1 - t0,
        "layout_s": t2 - t1,
        "write_s": t3 - t2,
        "total_s": t3 - t0,
        "pages": len(document.pages),
        "size_bytes": pdf_path.stat().st_size,
    }
