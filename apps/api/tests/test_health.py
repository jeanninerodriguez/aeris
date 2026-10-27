import io
import json
import logging

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, text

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
