"""Protección común de las semillas de desarrollo (seed_dev.py y seed_demo.py).

Solo admite bases de datos locales y contraseñas propias. No hay variable ni parámetro para
saltársela. Los mensajes nombran la variable, nunca su valor ni la URL: como mucho, el host.
"""

import ipaddress
import re
from collections.abc import Mapping, Sequence

from sqlalchemy import URL

# Lista cerrada, comparada tal cual. «postgres» es el servicio de infra/docker-compose.yml.
ALLOWED_HOSTS = ("localhost", "127.0.0.1", "::1", "postgres")
# libpq las lee del entorno del proceso y desvían la conexión aunque el host de la URL sea local.
FORBIDDEN_ENV_VARS = ("PGHOSTADDR", "PGSERVICE")
# El marcador de .env.example.
PLACEHOLDER = "cambia-esto"


class SeedGuardError(Exception):
    """Destino o contraseña no admitidos. El mensaje no lleva secretos ni URL."""


def _printable_host(host: str) -> bool:
    """Solo se repite en el mensaje un nombre de host o una IP: podría ser un secreto mal puesto."""
    if re.fullmatch(r"[A-Za-z0-9.-]{1,253}", host):
        return True
    if "%" in host:  # el identificador de zona de IPv6 admite casi cualquier texto
        return False
    try:
        ipaddress.ip_address(host)
    except ValueError:
        return False
    return True


def check_seed_targets(
    urls: Sequence[URL], passwords: Mapping[str, str], process_env: Mapping[str, str]
) -> None:
    """Lanza SeedGuardError si algún destino o contraseña no es admisible. No abre conexiones.

    `process_env` es el entorno real del proceso (os.environ), el que lee libpq.
    """
    redirections = [name for name in FORBIDDEN_ENV_VARS if name in process_env]
    if redirections:
        raise SeedGuardError(f"Quita del entorno {', '.join(redirections)}.")
    for url in urls:
        if url.host not in ALLOWED_HOSTS:
            shown = f" (recibido: {url.host})" if url.host and _printable_host(url.host) else ""
            raise SeedGuardError(
                "POSTGRES_HOST debe ser exactamente uno de estos: "
                f"{', '.join(ALLOWED_HOSTS)}{shown}."
            )
        if url.query:  # ?host= o ?hostaddr= cambian el destino
            raise SeedGuardError("La URL de la base de datos no admite parámetros de consulta.")
    blank = [name for name, value in passwords.items() if not value.strip()]
    if blank:
        raise SeedGuardError(f"{', '.join(blank)}: la contraseña está vacía.")
    placeholder = [
        name for name, value in passwords.items() if value.strip().casefold() == PLACEHOLDER
    ]
    if placeholder:
        raise SeedGuardError(
            f"{', '.join(placeholder)}: sigue con el valor de ejemplo de .env.example. "
            "Pon una contraseña propia."
        )
