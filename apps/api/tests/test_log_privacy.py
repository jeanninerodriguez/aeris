"""Ni logs ni respuestas llevan email, token, hash ni «parameters» cuando falla la BD.

Los errores de BD se inyectan con un motor SIN hide_parameters (el caso más peligroso): el
formateador de logs debe recortar el texto de la sentencia y los valores por su cuenta.
"""

import io
import logging
import re
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import sessionmaker

from aeris import db as aeris_db
from aeris.auth import router as auth_router
from aeris.auth.session import hash_token
from aeris.config import get_settings
from aeris.logging import JsonFormatter
from tests.conftest import MigratedDb
from tests.test_auth_http import LOGIN, ME, SESSION_COOKIE, build_app, make_user
from tests.test_auth_http import admin as admin
from tests.test_auth_http import db as db

FIXED_TOKEN = "tok-reconocible-0123456789abcdef"
SRC = Path(__file__).resolve().parents[1] / "src" / "aeris"


@pytest.fixture
def leaky_engine(db: MigratedDb) -> Iterator[Engine]:
    engine = create_engine(db.app_url, hide_parameters=False)
    yield engine
    engine.dispose()


def fail_on(engine: Engine, fragment: str) -> None:
    from sqlalchemy import event

    @event.listens_for(engine, "before_cursor_execute")
    def _boom(conn: Any, cursor: Any, statement: str, params: Any, *a: Any) -> None:
        if fragment in statement:
            raise OperationalError(statement, params, Exception("conexion perdida"))


@pytest.fixture
def log_stream() -> Iterator[io.StringIO]:
    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    handler.setFormatter(JsonFormatter())
    yield stream
    logging.getLogger().removeHandler(handler)


def attach(stream: io.StringIO) -> logging.Handler:
    handler = logging.StreamHandler(stream)
    handler.setFormatter(JsonFormatter())
    logging.getLogger().addHandler(handler)
    return handler


def assert_clean(text_: str, secrets: list[str], *, strict: bool = False) -> None:
    # En el log, los nombres de código del traceback (p. ej. «distilled_parameters») son normales;
    # lo que no puede aparecer es el volcado «[parameters: ...]». En la respuesta, ni la palabra.
    assert "[parameters" not in text_.lower()
    assert "[sql" not in text_.lower() or not strict
    if strict:
        assert "parameters" not in text_.lower()
    for secret in secrets:
        assert secret not in text_


def run(engine: Engine, fragment: str, stream: io.StringIO, call: Any) -> Any:
    fail_on(engine, fragment)
    factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    with TestClient(build_app(factory, None), raise_server_exceptions=False) as client:
        handler = attach(stream)
        try:
            return call(client)
        finally:
            logging.getLogger().removeHandler(handler)


def test_login_lookup_error_leaks_nothing(leaky_engine: Engine, log_stream: io.StringIO) -> None:
    email = "persona.reconocible@ejemplo.test"
    response = run(
        leaky_engine,
        "login_lookup",
        log_stream,
        lambda c: c.post(LOGIN, json={"email": email, "password": "correct-horse-battery"}),
    )
    assert response.status_code == 500
    logs = log_stream.getvalue()
    assert "Error no controlado" in logs
    assert_clean(logs, [email])
    assert_clean(response.text, [email], strict=True)


def test_create_session_error_leaks_nothing(
    leaky_engine: Engine,
    admin: Engine,
    log_stream: io.StringIO,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(auth_router, "new_token", lambda: FIXED_TOKEN)
    user = make_user(admin)
    response = run(
        leaky_engine,
        "create_session",
        log_stream,
        lambda c: c.post(LOGIN, json={"email": user["email"], "password": "correct-horse-battery"}),
    )
    assert response.status_code == 500
    logs = log_stream.getvalue()
    assert "Error no controlado" in logs
    secrets = [user["email"], FIXED_TOKEN, hash_token(FIXED_TOKEN)]
    assert_clean(logs, secrets)
    assert_clean(response.text, secrets, strict=True)
    assert_clean(str(response.headers), secrets)


def test_resolve_session_error_leaks_nothing(leaky_engine: Engine, log_stream: io.StringIO) -> None:
    def call(client: TestClient) -> Any:
        client.cookies.set(SESSION_COOKIE, FIXED_TOKEN)
        return client.get(ME)

    response = run(leaky_engine, "resolve_session", log_stream, call)
    assert response.status_code == 500
    logs = log_stream.getvalue()
    assert "Error no controlado" in logs
    secrets = [FIXED_TOKEN, hash_token(FIXED_TOKEN)]
    assert_clean(logs, secrets)
    assert_clean(response.text, secrets, strict=True)


def test_engine_hides_parameters(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("POSTGRES_PASSWORD", "x")
    aeris_db.get_engine.cache_clear()
    get_settings.cache_clear()
    try:
        assert aeris_db.get_engine().hide_parameters is True
    finally:
        aeris_db.get_engine.cache_clear()
        aeris_db.get_session_factory.cache_clear()


def test_no_application_engine_exposes_parameters() -> None:
    for path in [*SRC.rglob("*.py"), *(SRC.parents[1] / "scripts").glob("*.py")]:
        code = path.read_text()
        for match in re.finditer(r"create_engine\((?:[^()]|\([^()]*\))*\)", code):
            assert "hide_parameters=True" in match.group(0), f"{path}: {match.group(0)}"


def test_no_logger_call_emits_sensitive_values() -> None:
    sensitive = re.compile(r"email|token|hash|cookie|password|secret", re.IGNORECASE)
    for path in SRC.rglob("*.py"):
        if path.name == "logging.py":
            continue
        code = path.read_text()
        for match in re.finditer(r"logger\.\w+\((?:[^()]|\([^()]*\))*\)", code):
            call = match.group(0)
            # El evento «session_expiry_invalid» es un nombre, no un valor.
            call = call.replace("session_expiry_invalid", "").replace("csrf_failed", "")
            call = call.replace("bad_password", "")
            assert not sensitive.search(call), f"{path}: {call}"
