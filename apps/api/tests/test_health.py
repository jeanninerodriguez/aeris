import io
import json
import logging
import time
from contextlib import contextmanager
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import Engine, create_engine, text

from aeris.config import Settings, get_settings
from aeris.db import get_engine
from aeris.logging import JsonFormatter
from aeris.main import app

client = TestClient(app, raise_server_exceptions=False)


def _db_available() -> bool:
    try:
        with get_engine().connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception:
        return False
    return True


@pytest.fixture
def broken_db():
    # Puerto sin servicio: simula la base de datos caída.
    engine: Engine = create_engine(
        "postgresql+psycopg://x:secret-pw@127.0.0.1:1/none", connect_args={"connect_timeout": 1}
    )
    app.dependency_overrides[get_engine] = lambda: engine
    yield
    app.dependency_overrides.clear()


class _SlowEngine:
    """Motor falso cuyo connect() bloquea: simula una resolución DNS o un TCP colgados."""

    def __init__(self, delay_s: float) -> None:
        self.delay_s = delay_s

    @contextmanager
    def connect(self) -> Any:
        time.sleep(self.delay_s)
        yield _FakeConnection()


class _FakeConnection:
    def execute(self, *args: object, **kwargs: object) -> None:
        return None


def _use_engine_and_limit(engine: object, limit_s: float | None) -> None:
    app.dependency_overrides[get_engine] = lambda: engine
    if limit_s is not None:
        app.dependency_overrides[get_settings] = lambda: Settings(
            _env_file=None, health_db_timeout_s=limit_s
        )


@pytest.fixture(autouse=True)
def _clear_overrides():
    yield
    app.dependency_overrides.clear()


@pytest.mark.skipif(
    not _db_available(),
    reason=(
        "PostgreSQL local no disponible como aeris_app: levanta infra/ y ejecuta "
        "scripts/provision_roles.py y alembic upgrade head (infra/README.md)"
    ),
)
def test_health_ok_with_real_database() -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert response.json()["database"] == "up"


def test_health_degraded_without_leaking_details(broken_db: None) -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 503
    assert response.json()["database"] == "down"
    assert "secret-pw" not in response.text
    assert "psycopg" not in response.text


def test_health_returns_503_within_limit_when_database_hangs() -> None:
    _use_engine_and_limit(_SlowEngine(delay_s=2.0), limit_s=0.3)
    started = time.monotonic()
    response = client.get("/api/v1/health")
    elapsed = time.monotonic() - started
    assert response.status_code == 503
    assert elapsed < 1.0
    assert set(response.json()) == {"status", "database", "version"}
    assert response.json()["database"] == "down"


def test_health_returns_503_within_default_limit_when_host_does_not_resolve() -> None:
    engine = create_engine(
        "postgresql+psycopg://x:secret-pw@no-such-host.invalid:5432/none",
        connect_args={"connect_timeout": 30},
    )
    started = time.monotonic()
    app.dependency_overrides[get_engine] = lambda: engine
    response = client.get("/api/v1/health")
    elapsed = time.monotonic() - started
    assert response.status_code == 503
    assert elapsed <= 2.5
    for leaked in ("secret-pw", "psycopg", "no-such-host"):
        assert leaked not in response.text


def test_health_slow_but_within_limit_is_ok() -> None:
    _use_engine_and_limit(_SlowEngine(delay_s=0.1), limit_s=1.0)
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json()["database"] == "up"


def test_health_limit_comes_from_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    assert Settings(_env_file=None).health_db_timeout_s == 2.0
    monkeypatch.setenv("HEALTH_DB_TIMEOUT_S", "1.5")
    assert Settings(_env_file=None).health_db_timeout_s == 1.5


@pytest.mark.parametrize("value", ["0", "-1", "11"])
def test_health_limit_rejects_invalid_values(monkeypatch: pytest.MonkeyPatch, value: str) -> None:
    monkeypatch.setenv("HEALTH_DB_TIMEOUT_S", value)
    with pytest.raises(ValidationError):
        Settings(_env_file=None)


def test_openapi_is_available() -> None:
    response = client.get("/openapi.json")
    assert response.status_code == 200
    assert "/api/v1/health" in response.json()["paths"]


def test_response_carries_request_id_and_reuses_a_safe_one() -> None:
    assert client.get("/nope").headers["X-Request-ID"]
    response = client.get("/nope", headers={"X-Request-ID": "abc-12345678"})
    assert response.headers["X-Request-ID"] == "abc-12345678"
    assert response.json()["error"]["request_id"] == "abc-12345678"
    unsafe = client.get("/nope", headers={"X-Request-ID": "bad id\t<x>"})
    assert unsafe.headers["X-Request-ID"] != "bad id\t<x>"


def test_not_found_uses_common_error_format() -> None:
    response = client.get("/api/v1/nope")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"


def test_unhandled_error_has_no_traceback(caplog: pytest.LogCaptureFixture) -> None:
    @app.get("/boom-test")
    def boom() -> None:
        raise RuntimeError("detalle-interno /srv/secreto.py")

    with caplog.at_level(logging.ERROR):
        response = client.get("/boom-test")
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "internal_error"
    assert "detalle-interno" not in response.text
    assert "Traceback" not in response.text
    assert response.json()["error"]["request_id"] == response.headers["X-Request-ID"]
    app.router.routes.pop()


def test_access_log_is_json_with_request_id() -> None:
    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    handler.setFormatter(JsonFormatter())
    access_logger = logging.getLogger("aeris.access")
    access_logger.addHandler(handler)
    try:
        client.get("/api/v1/nope", headers={"X-Request-ID": "log-test-1234"})
    finally:
        access_logger.removeHandler(handler)
    entry = json.loads(stream.getvalue().splitlines()[-1])
    assert entry["request_id"] == "log-test-1234"
    assert entry["status"] == 404
    assert "tenant_id" not in entry
