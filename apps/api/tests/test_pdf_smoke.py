"""Humo del motor de PDF (S8, paso 1): WeasyPrint renderiza y embebe las fuentes de marca.

Sin red: el `url_fetcher` rechaza todo. Si faltan las librerías de sistema (Pango), el módulo se
omite con motivo en lugar de fallar por un error de carga.
"""

import io
from pathlib import Path

import pytest
from pypdf import PdfReader

from aeris.reports.fetcher import LocalOnlyFetcher

try:
    from weasyprint import CSS, HTML
    from weasyprint.text.fonts import FontConfiguration
    from weasyprint.urls import FatalURLFetchingError
except OSError as exc:  # faltan Pango / HarfBuzz en el sistema
    pytest.skip(
        f"WeasyPrint no puede cargar sus librerías de sistema: {exc}", allow_module_level=True
    )

FONTS = Path(__file__).resolve().parent.parent / "assets" / "fonts"

HTML_DOC = (
    "<html><body><h1 class='t'>Informe de intervención</h1>"
    "<p class='b'>Conformidad con la intervención.</p></body></html>"
)


def _css() -> str:
    mont = (FONTS / "Montserrat[wght].ttf").as_uri()
    inter = (FONTS / "Inter[opsz,wght].ttf").as_uri()
    return (
        f"@font-face {{ font-family: 'Montserrat'; font-weight: 700; src: url('{mont}'); }}"
        f"@font-face {{ font-family: 'Inter'; font-weight: 400; src: url('{inter}'); }}"
        ".t { font-family: 'Montserrat'; font-weight: 700 } .b { font-family: 'Inter' }"
    )


def test_font_files_and_licenses_are_present() -> None:
    names = {p.name for p in FONTS.iterdir()}
    assert {"Montserrat[wght].ttf", "Inter[opsz,wght].ttf"} <= names
    assert {"OFL-Montserrat.txt", "OFL-Inter.txt"} <= names


def test_render_embeds_brand_fonts_and_text() -> None:
    fetcher = LocalOnlyFetcher(FONTS)
    config = FontConfiguration()
    pdf = HTML(string=HTML_DOC, url_fetcher=fetcher).write_pdf(
        stylesheets=[CSS(string=_css(), url_fetcher=fetcher, font_config=config)],
        font_config=config,
    )
    assert pdf.startswith(b"%PDF")
    reader = PdfReader(io.BytesIO(pdf))
    assert "Informe de intervención" in reader.pages[0].extract_text()
    embedded: dict[str, bool] = {}
    for page in reader.pages:
        for ref in page["/Resources"]["/Font"].values():
            font = ref.get_object()
            target = (
                font["/DescendantFonts"][0].get_object() if "/DescendantFonts" in font else font
            )
            desc = target["/FontDescriptor"]
            embedded[str(font["/BaseFont"])] = any(
                k in desc for k in ("/FontFile", "/FontFile2", "/FontFile3")
            )
    assert any("Montserrat" in n for n in embedded), embedded
    assert any("Inter" in n for n in embedded), embedded
    assert all(embedded.values()), embedded


def test_fetcher_rejects_network_and_outside_files(tmp_path: Path) -> None:
    fetcher = LocalOnlyFetcher(FONTS)
    for url in ("https://example.com/x.css", "data:text/plain,hola", (tmp_path / "x").as_uri()):
        with pytest.raises(FatalURLFetchingError):
            fetcher.fetch(url)
