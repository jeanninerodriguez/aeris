"""scripts/seed_guard.py: destinos y contraseñas admitidos por las semillas. Sin conexiones."""

from collections.abc import Mapping

import pytest
from sqlalchemy import URL

import seed_guard  # scripts/ está en sys.path por conftest

URL_SECRET = "clave-url-ficticia-secreta"
PASSWORDS = {
    "SEED_PASSWORD_ADMIN": "admin-ficticia-1",
    "SEED_PASSWORD_MANAGER": "gerente-ficticia-1",
}
ALLOWED_HOSTS = ["localhost", "127.0.0.1", "::1", "postgres"]


def make_url(host: str | None = "127.0.0.1", query: Mapping[str, str] | None = None) -> URL:
    return URL.create(
        "postgresql+psycopg",
        username="rol_ficticio",
        password=URL_SECRET,
        host=host,
        port=5432,
        database="bd_ficticia",
        query=dict(query or {}),
    )


def rejection(
    urls: list[URL],
    passwords: Mapping[str, str] = PASSWORDS,
    process_env: Mapping[str, str] | None = None,
) -> str:
    """Mensaje del rechazo, comprobando que no arrastra secretos ni excepciones encadenadas."""
    with pytest.raises(seed_guard.SeedGuardError) as exc:
        seed_guard.check_seed_targets(urls, passwords, process_env or {})
    assert exc.value.__cause__ is None
    assert exc.value.__context__ is None
    message = str(exc.value)
    for forbidden in (URL_SECRET, "rol_ficticio", "bd_ficticia", "postgresql", "://"):
        assert forbidden not in message
    for value in passwords.values():
        if value.strip():
            assert value.strip().casefold() not in message.casefold()
    return message


# ------------------------------------------------------------ host


@pytest.mark.parametrize("host", ALLOWED_HOSTS)
def test_accepts_the_allowed_hosts_and_a_valid_password(host: str) -> None:
    passwords = dict(PASSWORDS)
    seed_guard.check_seed_targets([make_url(host), make_url(host)], passwords, {"PATH": "/bin"})
    assert passwords == PASSWORDS


@pytest.mark.parametrize(
    "host",
    [
        "db.example.com",
        "10.0.0.5",
        "0.0.0.0",  # noqa: S104
        "127.0.0.2",
        "localhost,otro",
        "127.0.0.1,db.example.com",
        "postgres.example.com",
        "localhost.",
        "LOCALHOST",
        " localhost",
        "",
        None,
    ],
)
def test_rejects_any_other_host(host: str | None) -> None:
    assert "POSTGRES_HOST" in rejection([make_url(host)])


@pytest.mark.parametrize("position", [0, 1])
def test_checks_every_url(position: int) -> None:
    urls = [make_url(), make_url()]
    urls[position] = make_url("db.example.com")
    assert "db.example.com" in rejection(urls)


@pytest.mark.parametrize(
    "host",
    ["usuario:secreto-pegado@db.example.com", "db.example.com/secreto-pegado",
     "usuario:secreto-pegado", "db secreto-pegado", "fe80::1%secreto-pegado"],
)  # fmt: skip
def test_message_omits_a_host_with_improper_characters(host: str) -> None:
    assert "secreto-pegado" not in rejection([make_url(host)])


@pytest.mark.parametrize(
    "query",
    [
        {"host": "db.example.com", "hostaddr": "10.0.0.5"},
        {"host": "db.example.com"},
        {"hostaddr": "10.0.0.5"},
        {"service": "secreto-consulta"},
        {"sslmode": "require"},
    ],
)
def test_rejects_any_query_parameter(query: dict[str, str]) -> None:
    message = rejection([make_url(), make_url(query=query)])
    assert "parámetros" in message
    for value in query.values():
        assert value not in message


@pytest.mark.parametrize("name", ["PGHOSTADDR", "PGSERVICE"])
@pytest.mark.parametrize("value", ["secreto-entorno", ""])
def test_rejects_libpq_redirections_in_the_environment(name: str, value: str) -> None:
    message = rejection([make_url()], process_env={name: value})
    assert name in message
    assert "secreto-entorno" not in message


# ------------------------------------------------------------ contraseñas


@pytest.mark.parametrize(
    "value",
    ["cambia-esto", "CAMBIA-ESTO", "Cambia-Esto", "  cambia-esto  ", "\tcambia-esto\n"],
)
def test_rejects_the_placeholder(value: str) -> None:
    message = rejection([make_url()], {**PASSWORDS, "SEED_PASSWORD_MANAGER": value})
    assert "SEED_PASSWORD_MANAGER" in message
    assert "SEED_PASSWORD_ADMIN" not in message
    assert "ejemplo" in message


@pytest.mark.parametrize("value", ["", "   ", " " * 12, "\t\n" * 6])
def test_rejects_empty_and_blank_passwords(value: str) -> None:
    message = rejection([make_url()], {**PASSWORDS, "SEED_PASSWORD_ADMIN": value})
    assert "SEED_PASSWORD_ADMIN" in message
    assert "vacía" in message


def test_names_every_wrong_password() -> None:
    message = rejection([make_url()], {name: "cambia-esto" for name in PASSWORDS})
    for name in PASSWORDS:
        assert name in message


@pytest.mark.parametrize(
    "value", ["  clave con espacios  ", "cambia-esto-por-otra", "mi-cambia-esto"]
)
def test_accepts_and_does_not_modify_valid_passwords(value: str) -> None:
    passwords = {"SEED_PASSWORD_ADMIN": value}
    seed_guard.check_seed_targets([make_url()], passwords, {})
    assert passwords == {"SEED_PASSWORD_ADMIN": value}
