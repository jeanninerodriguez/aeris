"""Contraseñas con Argon2id (argon2-cffi, parámetros por defecto de la librería)."""

import secrets

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

MIN_PASSWORD_LENGTH = 10

_HASHER = PasswordHasher()  # Argon2id


def hash_password(password: str) -> str:
    """Hash para un alta o cambio de contraseña. Exige el mínimo de 10 caracteres."""
    if len(password) < MIN_PASSWORD_LENGTH:
        raise ValueError("password_too_short")
    return _HASHER.hash(password)


def _verify(password_hash: str, password: str) -> bool:
    try:
        return _HASHER.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def verify_password(password_hash: str, password: str) -> bool:
    return _verify(password_hash, password)


# Hash ficticio con los mismos parámetros que los reales (se calcula al importar, con una
# contraseña aleatoria que nadie conoce). Sirve para gastar el mismo tiempo cuando el email no
# existe y que la respuesta no delate qué cuentas existen.
DUMMY_HASH = _HASHER.hash("dummy-" + secrets.token_urlsafe(16))


def verify_dummy(password: str) -> None:
    _verify(DUMMY_HASH, password)
