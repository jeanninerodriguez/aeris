"""Informe PDF (S8 paso 4): renderizado de `ReportData` con WeasyPrint, sin BD ni red.

Si faltan las librerías de sistema (Pango) el módulo se omite con motivo.
"""

import io
import time
import uuid
from dataclasses import replace
from datetime import UTC, datetime
from decimal import Decimal

import pytest
from pypdf import PdfReader

try:
    from aeris.reports.render import render_pdf
except OSError as exc:  # faltan Pango / HarfBuzz en el sistema
    pytest.skip(f"WeasyPrint no puede cargar sus librerías: {exc}", allow_module_level=True)

from aeris.reports.model import ChecklistLine, ReportImages
from tests.report_helpers import (
    ASSETS,
    DRIFT_NOTICE,
    FORBIDDEN,
    LOGO_ORANGE,
    PHOTO_IDS,
    SNAPSHOT_HASH,
    UNAVAILABLE,
    jpeg,
    pdf_image_count,
    pdf_pages,
    pdf_text,
    sample_data,
    sample_images,
)


def render(data=None, images=None) -> bytes:  # type: ignore[no-untyped-def]
    return render_pdf(data or sample_data(), images or sample_images(), assets_dir=ASSETS)


def test_renders_a_pdf_with_the_brand_fonts_embedded() -> None:
    pdf = render()
    assert pdf.startswith(b"%PDF")
    reader = PdfReader(io.BytesIO(pdf))
    names = set()
    for page in reader.pages:
        for ref in page["/Resources"]["/Font"].values():
            font = ref.get_object()
            target = (
                font["/DescendantFonts"][0].get_object() if "/DescendantFonts" in font else font
            )
            assert any(
                k in target["/FontDescriptor"] for k in ("/FontFile", "/FontFile2", "/FontFile3")
            )
            names.add(str(font["/BaseFont"]))
    assert any("Montserrat" in n for n in names) and any("Inter" in n for n in names), names


def test_first_page_is_the_header_with_company_customer_installation_equipment_and_wo() -> None:
    pages = pdf_pages(render())
    first = pages[0]
    for expected in (
        "Informe de intervención",
        "Climas del Sur S.L.",
        "B00000000",
        "Comunidad Ficticia 12",
        "Edificio Sol",
        "Calle Falsa 123",
        "41001 Sevilla",
        "Split de pared",
        "MarcaUno ModeloX",
        "SN-0001",
        "Cassette",
        "Preventiva",
        "Luis Técnico",
        "12345678",  # identificador corto de la OT
    ):
        assert expected in first, expected
    # El detalle empieza en la página siguiente.
    assert "Checklist" not in first and "Mediciones" not in first
    assert "Checklist" in pages[1]


def test_header_has_the_aeris_logo_only_on_the_first_page() -> None:
    reader = PdfReader(io.BytesIO(render()))
    with_logo = []
    for page in reader.pages:
        fills: set[tuple[float, ...]] = set()

        def visitor(op: bytes, args: list, cm: list, tm: list) -> None:  # type: ignore[type-arg]
            if op in (b"rg", b"sc", b"scn"):
                fills.add(tuple(round(float(a), 2) for a in args))  # noqa: B023

        page.extract_text(visitor_operand_before=visitor)
        with_logo.append(LOGO_ORANGE in fills)
    assert with_logo[0] and not any(with_logo[1:]), with_logo


def test_logo_asset_is_an_exact_copy_of_the_brand_logo_a() -> None:
    """La imagen de la API no incluye `packages/tokens`: la copia no puede divergir del original."""
    name = "Aeris_logo_A_horizontal.svg"
    original = ASSETS.parents[2] / "packages" / "tokens" / "assets" / name
    assert (ASSETS / "logo" / name).read_bytes() == original.read_bytes()


def test_dates_are_shown_in_europe_madrid() -> None:
    text = pdf_text(render())
    assert "24/11/2026 23:30" in text  # firma: 22:30 UTC en invierno (UTC+1)
    assert "25/11/2026 09:05" in text  # aprobación: 08:05 UTC
    summer = sample_data(
        signature=replace(
            sample_data().signature, signed_at=datetime(2026, 7, 1, 22, 30, tzinfo=UTC)
        )
    )
    assert "02/07/2026 00:30" in pdf_text(render(summer))  # UTC+2 en verano


def test_checklist_results_and_observations() -> None:
    text = pdf_text(render())
    for expected in (
        "Filtros de aire",
        "Correcto",
        "No aplica",
        "Incidencia",
        "Aislante deteriorado en el patio",
    ):
        assert expected in text, expected


def test_measurements_use_spanish_decimals_units_and_not_measured() -> None:
    text = pdf_text(render())
    assert "Temperatura de inyección" in text and "12,50 °C" in text
    assert "Temperatura de retorno" in text and "24,00 °C" in text
    assert "Velocidad del aire" in text and "No medido" in text


def test_photos_are_embedded_in_a_two_column_grid() -> None:
    pdf = render()
    assert pdf_image_count(pdf) == 4  # 3 fotos y el trazo de la firma
    placed: list[tuple[int, int]] = []  # (x, y) de cada foto (las más altas que la firma)

    def visitor(op: bytes, args: list, cm: list, tm: list) -> None:  # type: ignore[type-arg]
        if op == b"Do" and abs(cm[3]) > 120:
            placed.append((round(float(cm[4])), round(float(cm[5]))))

    for page in PdfReader(io.BytesIO(pdf)).pages:
        page.extract_text(visitor_operand_before=visitor)
    assert len(placed) == 3, placed
    assert len({x for x, _ in placed}) == 2, placed  # dos columnas
    assert len({y for _, y in placed}) == 2, placed  # dos en la primera fila y una en la siguiente


def test_photo_captions_have_number_and_capture_date() -> None:
    text = pdf_text(render())
    assert "Foto 1" in text and "Foto 3" in text
    assert "24/11/2026 11:15" in text  # 10:15 UTC


def test_unavailable_photo_and_signature_show_the_marker() -> None:
    images = ReportImages(
        photos={PHOTO_IDS[0]: None, PHOTO_IDS[1]: sample_images().photos[PHOTO_IDS[1]]},
        signature=None,
    )
    pdf = render(images=images)
    text = pdf_text(pdf)
    assert text.count(UNAVAILABLE) == 3  # foto 1, foto 3 (sin entrada) y la firma
    assert pdf_image_count(pdf) == 1


def test_signature_block_has_signer_role_time_hash_and_technician() -> None:
    text = pdf_text(render())
    for expected in (
        "Conformidad con la intervención",
        "Evidencias de firma",
        "Ana Cliente",
        "Presidenta de la comunidad",
        "24/11/2026 23:30",
        "Luis Técnico",
        "Huella SHA-256 del parte",
    ):
        assert expected in text, expected
    assert SNAPSHOT_HASH in text.replace(" ", "")


def test_hash_is_in_the_footer_of_every_page() -> None:
    images = sample_images()
    many = replace(
        sample_data(),
        photos=sample_data().photos * 3,
    )
    pages = pdf_pages(render(many, images))
    assert len(pages) >= 3
    assert all(SNAPSHOT_HASH[:16] in page.replace(" ", "") for page in pages)


def test_approval_shows_who_and_when() -> None:
    text = pdf_text(render())
    # Etiqueta y valor como el resto de campos (sin dos puntos): quién, encima de cuándo.
    assert "Aprobado por Gema Gerente Fecha y hora de la aprobación 25/11/2026 09:05" in text


def test_approval_fields_have_small_label_and_bold_value_like_the_other_fields() -> None:
    styles: dict[str, tuple[str, float]] = {}

    def visitor(text: str, cm: list, tm: list, font: dict, size: float) -> None:  # type: ignore[type-arg]
        if font and text.strip():
            styles[text.strip()] = (str(font["/BaseFont"]).split("+")[-1], round(size, 2))

    for page in PdfReader(io.BytesIO(render())).pages:
        page.extract_text(visitor_text=visitor)

    def style(fragment: str) -> tuple[str, float]:
        return next(v for k, v in styles.items() if fragment in k)

    assert style("Aprobado por") == style("Fecha y hora de la firma")
    assert style("Gema Gerente") == style("Presidenta de la comunidad")
    assert style("Fecha y hora de la aprobación") == style("Fecha y hora de la firma")
    assert style("25/11/2026 09:05") == style("Presidenta de la comunidad")


def test_drift_notice_only_when_changed_after_signature() -> None:
    assert DRIFT_NOTICE not in pdf_text(render())
    assert DRIFT_NOTICE in pdf_text(render(sample_data(changed_after_signature=True)))


def test_no_forbidden_phrases_in_the_rendered_text() -> None:
    assert FORBIDDEN.search(pdf_text(render(sample_data(changed_after_signature=True)))) is None


def test_user_text_is_escaped_and_never_fetched() -> None:
    hostile = '<img src="https://example.com/rastreo.png"><b>negrita</b> & "comillas"'
    data = sample_data(
        customer=replace(sample_data().customer, name=hostile),
        checklist=(ChecklistLine("Filtros", "incident", "<script>alert(1)</script>{{ 7*7 }}"),),
    )
    pdf = render(data)  # un fetch a la red haría fallar el render (url_fetcher cerrado)
    text = pdf_text(pdf)
    assert "<b>negrita</b>" in text and "<script>alert(1)</script>{{ 7*7 }}" in text
    assert "49" not in text.replace("12345678", "")
    assert pdf_image_count(pdf) == 4


def test_worst_case_observations_render_fast() -> None:
    """9 observaciones de 2000 caracteres (el máximo del esquema) se renderizan en segundos.

    Con `overflow-wrap: anywhere` y filas indivisibles el render tardaba 55 s (170 s con 8800
    caracteres) y habría ocurrido dentro de la transacción de aprobación.
    """
    long = ("Observación de prueba con varias palabras para que haya saltos de línea. " * 40)[:2000]
    lines = tuple(ChecklistLine(f"Punto {n}", "incident", long) for n in range(9))
    started = time.monotonic()
    pdf = render(sample_data(checklist=lines))
    assert time.monotonic() - started < 15
    assert "Observación de prueba con varias palabras" in pdf_text(pdf)


def test_unbroken_long_word_does_not_overflow_or_hang() -> None:
    word = "x" * 1990
    started = time.monotonic()
    pdf = render(sample_data(checklist=(ChecklistLine("Filtros", "incident", word),)))
    assert time.monotonic() - started < 15
    assert word[:100] in pdf_text(pdf).replace(" ", "")


def test_ten_photos_render() -> None:
    ids = tuple(uuid.UUID(int=1000 + n) for n in range(10))
    photos = tuple(replace(sample_data().photos[0], id=pid) for pid in ids)
    images = ReportImages(
        photos={pid: jpeg((20 * n + 10, 80, 160)) for n, pid in enumerate(ids)},
        signature=sample_images().signature,
    )
    pdf = render(sample_data(photos=photos), images)
    assert pdf_image_count(pdf) == 11
    assert pdf_text(pdf).count("Foto ") >= 10


def test_work_order_without_checklist_says_so() -> None:
    data = sample_data(checklist=(), measurements=())
    text = pdf_text(render(data))
    assert "Esta orden de trabajo no lleva checklist." in text


def test_measurement_values_are_rounded_half_up_to_two_decimals() -> None:
    data = sample_data(
        measurements=(replace(sample_data().measurements[0], value=Decimal("7.005")),)
    )
    assert "7,01 °C" in pdf_text(render(data))
