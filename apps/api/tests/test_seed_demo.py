"""scripts/seed_demo.py: usa la protección común de las semillas. Sin BD ni almacenamiento."""

from pathlib import Path
from typing import Any

import pytest

import seed_demo  # scripts/ está en sys.path por conftest
from aeris.config import Settings

OWNER_SECRET = "clave-owner-ficticia-secreta"
APP_SECRET = "clave-app-ficticia-secreta"
PASSWORDS = {
    "AERIS_DEMO_MANAGER_PASSWORD": "gerente-demo-ficticia-1",
    "AERIS_DEMO_TECH_PASSWORD": "tecnico-demo-ficticia-1",
}


def fake_settings(host: str) -> Settings:
    return Settings(
        _env_file=None,  # type: ignore[call-arg]
        aeris_env="local",
        postgres_host=host,
        postgres_port=1,
        postgres_db="bd_ficticia",
        db_connect_timeout_s=1,
        aeris_owner_user="rol_owner_ficticio",
        aeris_owner_password=OWNER_SECRET,
        aeris_app_user="rol_app_ficticio",
        aeris_app_password=APP_SECRET,
        s3_endpoint_url="http://127.0.0.1:1",
        s3_bucket="bucket-ficticio",
        s3_access_key_id="id-ficticio",
        s3_secret_access_key="secreto-s3-ficticio",
        cookie_domain=None,
        cookie_path="/",
    )


class FakeEngine:
    def dispose(self) -> None:
        return None


class Demo:
    """Todo lo que podría conectar o escribir queda sustituido; solo se anotan las llamadas."""

    def __init__(self, monkeypatch: pytest.MonkeyPatch) -> None:
        self.monkeypatch = monkeypatch
        self.engine_hosts: list[str | None] = []
        self.seeded: list[dict[str, str]] = []
        self.use_host("127.0.0.1")
        monkeypatch.setattr(seed_demo, "create_engine", self._create_engine)
        monkeypatch.setattr(seed_demo, "check_database", lambda owner, app: None)
        monkeypatch.setattr(seed_demo, "read_state", lambda owner, variant: None)
        monkeypatch.setattr(seed_demo, "seed", self._seed)

    def use_host(self, host: str) -> None:
        settings = fake_settings(host)
        self.monkeypatch.setattr(seed_demo, "get_settings", lambda: settings)

    def _create_engine(self, url: Any, **_: Any) -> FakeEngine:
        self.engine_hosts.append(url.host)
        return FakeEngine()

    def _seed(self, settings: Settings, passwords: dict[str, str], *_: Any) -> int:
        self.seeded.append(dict(passwords))
        return 0


@pytest.fixture
def demo(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Demo:
    monkeypatch.chdir(tmp_path)  # main() cambia de directorio; así se restaura al terminar
    for name in ("PGHOSTADDR", "PGSERVICE", seed_demo.VARIANT_VAR):
        monkeypatch.delenv(name, raising=False)
    for name, value in PASSWORDS.items():
        monkeypatch.setenv(name, value)
    return Demo(monkeypatch)


def assert_rejected(demo: Demo, capsys: pytest.CaptureFixture[str]) -> str:
    code = seed_demo.main([])
    captured = capsys.readouterr()
    assert code == 1
    assert demo.engine_hosts == []
    assert demo.seeded == []
    assert captured.err.startswith("Error: "), captured.err
    dump = captured.out + captured.err
    for forbidden in (OWNER_SECRET, APP_SECRET, "rol_owner", "rol_app", "postgresql", "://"):
        assert forbidden not in dump
    for value in PASSWORDS.values():
        assert value not in dump
    assert "cambia-esto" not in dump.casefold()
    return captured.err


@pytest.mark.parametrize("host", ["db.example.com", "127.0.0.2", "localhost,db.example.com", ""])
def test_rejects_a_non_local_database_host(
    host: str, demo: Demo, capsys: pytest.CaptureFixture[str]
) -> None:
    demo.use_host(host)
    assert "POSTGRES_HOST" in assert_rejected(demo, capsys)


@pytest.mark.parametrize("value", ["cambia-esto", "  CAMBIA-ESTO ", "", "   ", " " * 12])
@pytest.mark.parametrize("var", sorted(PASSWORDS))
def test_rejects_an_invalid_password(
    var: str,
    value: str,
    demo: Demo,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    monkeypatch.setenv(var, value)
    error = assert_rejected(demo, capsys)
    assert var in error
    assert "caracteres" not in error  # el marcador y el vacío se avisan antes que la longitud


@pytest.mark.parametrize("name", ["PGHOSTADDR", "PGSERVICE"])
def test_rejects_libpq_redirections(
    name: str, demo: Demo, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setenv(name, "10.0.0.5")
    error = assert_rejected(demo, capsys)
    assert name in error
    assert "10.0.0.5" not in error


@pytest.mark.parametrize("host", ["localhost", "127.0.0.1", "::1", "postgres"])
def test_valid_data_passes_the_check(
    host: str, demo: Demo, capsys: pytest.CaptureFixture[str]
) -> None:
    demo.use_host(host)
    assert seed_demo.main([]) == 0, capsys.readouterr().err
    assert demo.engine_hosts == [host, host]
    assert demo.seeded == [PASSWORDS]
