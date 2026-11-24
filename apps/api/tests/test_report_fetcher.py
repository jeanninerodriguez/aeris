"""`url_fetcher` cerrado del informe: solo `aeris-img:` y archivos de assets/fonts (ADR 0003).

Se comprueba la ruta YA resuelta: ni `../`, ni `%2e%2e`, ni enlaces simbólicos pueden sacar de la
carpeta. Todo lo demás (red, `data:`, `file:` fuera de la raíz) se rechaza y detiene el render.
"""

from pathlib import Path

import pytest
from weasyprint.urls import FatalURLFetchingError

from aeris.reports.fetcher import ReportFetcher


@pytest.fixture
def fonts(tmp_path: Path) -> Path:
    root = tmp_path / "assets" / "fonts"
    root.mkdir(parents=True)
    (root / "Inter.ttf").write_bytes(b"fuente-ficticia")
    (tmp_path / "assets" / "secreto.txt").write_text("fuera de fonts")
    return root


def body(response: object) -> bytes:
    data: bytes = response.read()  # type: ignore[attr-defined]
    return data


def test_serves_a_font_inside_the_root(fonts: Path) -> None:
    fetcher = ReportFetcher(fonts)
    assert body(fetcher.fetch((fonts / "Inter.ttf").as_uri())) == b"fuente-ficticia"


def test_serves_an_in_memory_image_with_its_mime_type(fonts: Path) -> None:
    fetcher = ReportFetcher(fonts, {"photo-1": (b"JPEGBYTES", "image/jpeg")})
    response = fetcher.fetch("aeris-img:photo-1")
    assert body(response) == b"JPEGBYTES"
    assert response.content_type == "image/jpeg"  # type: ignore[attr-defined]


@pytest.mark.parametrize("name", ["photo-2", "../photo-1", "photo-1/../photo-2", ""])
def test_unknown_image_names_are_rejected(fonts: Path, name: str) -> None:
    fetcher = ReportFetcher(fonts, {"photo-1": (b"x", "image/jpeg")})
    with pytest.raises(FatalURLFetchingError):
        fetcher.fetch(f"aeris-img:{name}")


@pytest.mark.parametrize(
    "url",
    [
        "https://example.com/x.png",
        "http://127.0.0.1:3900/bucket/key",
        "ftp://example.com/x",
        "data:image/png;base64,AAAA",
        "javascript:alert(1)",
        "file://otro-host/etc/passwd",
    ],
)
def test_network_and_other_schemes_are_rejected(fonts: Path, url: str) -> None:
    with pytest.raises(FatalURLFetchingError):
        ReportFetcher(fonts).fetch(url)


def test_file_outside_the_root_is_rejected(fonts: Path) -> None:
    with pytest.raises(FatalURLFetchingError):
        ReportFetcher(fonts).fetch((fonts.parent / "secreto.txt").as_uri())


@pytest.mark.parametrize(
    "suffix", ["/../secreto.txt", "/%2e%2e/secreto.txt", "/..%2fsecreto.txt", "/./../secreto.txt"]
)
def test_dot_dot_cannot_leave_the_root(fonts: Path, suffix: str) -> None:
    with pytest.raises(FatalURLFetchingError):
        ReportFetcher(fonts).fetch(fonts.as_uri() + suffix)


def test_file_symlink_pointing_outside_is_rejected(fonts: Path) -> None:
    (fonts / "enlace.ttf").symlink_to(fonts.parent / "secreto.txt")
    with pytest.raises(FatalURLFetchingError):
        ReportFetcher(fonts).fetch((fonts / "enlace.ttf").as_uri())


def test_directory_symlink_pointing_outside_is_rejected(fonts: Path) -> None:
    (fonts / "carpeta").symlink_to(fonts.parent, target_is_directory=True)
    with pytest.raises(FatalURLFetchingError):
        ReportFetcher(fonts).fetch((fonts / "carpeta" / "secreto.txt").as_uri())


def test_symlink_pointing_inside_the_root_is_allowed(fonts: Path) -> None:
    (fonts / "alias.ttf").symlink_to(fonts / "Inter.ttf")
    assert body(ReportFetcher(fonts).fetch((fonts / "alias.ttf").as_uri())) == b"fuente-ficticia"


def test_root_given_as_a_symlink_still_confines_to_its_real_folder(
    fonts: Path, tmp_path: Path
) -> None:
    alias = tmp_path / "alias-fonts"
    alias.symlink_to(fonts, target_is_directory=True)
    fetcher = ReportFetcher(alias)
    assert body(fetcher.fetch((alias / "Inter.ttf").as_uri())) == b"fuente-ficticia"
    with pytest.raises(FatalURLFetchingError):
        fetcher.fetch((fonts.parent / "secreto.txt").as_uri())
