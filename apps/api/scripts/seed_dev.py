"""Datos ficticios de desarrollo: dos empresas con usuarios de cada rol. Idempotente.

Solo para local. Se niega a ejecutarse si AERIS_ENV no vale exactamente «local». Antes de conectar,
seed_guard.py exige además que el host de PostgreSQL (POSTGRES_HOST) sea localhost, 127.0.0.1, ::1
o postgres; que la URL no lleve parámetros y que el entorno no tenga PGHOSTADDR ni PGSERVICE; y que
ninguna contraseña esté vacía, en blanco o con el valor de ejemplo de .env.example. No hay forma de
saltarse estas comprobaciones. Se conecta como aeris_owner (AERIS_OWNER_*) y fija app.tenant_id de
cada empresa que crea, porque las políticas RLS también cubren a aeris_owner (que no tiene
BYPASSRLS).

    cd apps/api
    AERIS_ENV=local SEED_PASSWORD_ADMIN=... SEED_PASSWORD_MANAGER=... \\
        SEED_PASSWORD_TECHNICIAN=... uv run python scripts/seed_dev.py

Las contraseñas (mínimo 10 caracteres) salen solo del entorno (o del .env de la raíz) y nunca se
imprimen. El usuario Gerente+Técnico usa la contraseña de Gerente; el inactivo, la de Técnico.
También crea, por empresa, 1 cliente, 1 instalación y 2 equipos con ids fijos; si ya existen no
los toca y --reset tampoco. Si un usuario ya existe no se toca (tampoco su contraseña) y se
avisa. Con --reset se restablecen solo los de @demo-a.test y @demo-b.test: contraseña, contador
de fallos, bloqueo y sesiones vivas (revocadas). No cambia active, roles, nombre ni empresa.
"""

import argparse
import os
import sys
import uuid
from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from sqlalchemy import URL, Connection, create_engine, text

import seed_guard
from aeris.auth.passwords import MIN_PASSWORD_LENGTH, hash_password

PASSWORD_VARS = ("SEED_PASSWORD_ADMIN", "SEED_PASSWORD_MANAGER", "SEED_PASSWORD_TECHNICIAN")

# (id fijo, nombre, CIF ficticio, dominio de email reservado .test)
TENANTS = (
    (
        uuid.UUID("00000000-0000-4000-8000-0000000000a1"),
        "Climas Demo A",
        "SEED-0001",
        "demo-a.test",
    ),
    (
        uuid.UUID("00000000-0000-4000-8000-0000000000b2"),
        "Climas Demo B",
        "SEED-0002",
        "demo-b.test",
    ),
)

# (parte local del email, nombre, roles, activo, variable de contraseña)
USERS = (
    ("admin", "Admin Ficticio", ["admin"], True, "SEED_PASSWORD_ADMIN"),
    ("gerente", "Gerente Ficticio", ["manager"], True, "SEED_PASSWORD_MANAGER"),
    ("tecnico", "Técnico Ficticio", ["technician"], True, "SEED_PASSWORD_TECHNICIAN"),
    ("gerente.tecnico", "Gerente Técnico Ficticio", ["manager", "technician"], True,
     "SEED_PASSWORD_MANAGER"),
    ("inactivo", "Inactivo Ficticio", ["technician"], False, "SEED_PASSWORD_TECHNICIAN"),
)  # fmt: skip

# Cliente, instalación y 2 equipos por empresa, con ids fijos (el sufijo a1 / b1 es la empresa).
# (letra de la empresa, dirección ficticia, NIF ficticio)
DEMO_DATA = {
    "a1": ("A", "Calle Ficticia 1", "SEED-CLI-A"),
    "b1": ("B", "Calle Ficticia 2", "SEED-CLI-B"),
}
DEMO_TENANT_SUFFIX = {TENANTS[0][0]: "a1", TENANTS[1][0]: "b1"}


def demo_id(kind: int, suffix: str) -> uuid.UUID:
    """1 cliente, 2 instalación, 3 y 4 equipos."""
    return uuid.UUID(f"00000000-0000-4000-8000-{kind:010d}{suffix}")


def check_environment(
    env: Mapping[str, str], url: URL | None, process_env: Mapping[str, str]
) -> tuple[URL, dict[str, str]]:
    """Valida entorno, destino y contraseñas; devuelve la URL y las contraseñas por variable."""
    if env.get("AERIS_ENV") != "local":
        raise SystemExit("Este script solo se ejecuta con AERIS_ENV=local.")
    missing = [v for v in PASSWORD_VARS if not env.get(v)]
    if missing:
        raise SystemExit(f"Faltan variables de entorno: {', '.join(missing)}.")
    if url is None:
        raise SystemExit("Falta la conexión de la base de datos.")
    passwords = {v: env[v] for v in PASSWORD_VARS}
    try:
        seed_guard.check_seed_targets([url], passwords, process_env)
    except seed_guard.SeedGuardError as exc:
        raise SystemExit(str(exc)) from None
    short = [v for v in PASSWORD_VARS if len(env[v]) < MIN_PASSWORD_LENGTH]
    if short:
        raise SystemExit(f"{', '.join(short)}: mínimo {MIN_PASSWORD_LENGTH} caracteres.")
    return url, passwords


@dataclass
class SeedResult:
    created: int = 0
    unchanged: int = 0
    reset: int = 0


def _seed_demo_data(conn: Connection, tenant_id: uuid.UUID) -> None:
    """Crea, si faltan, cliente, instalación y 2 equipos de la empresa (no los modifica)."""
    suffix = DEMO_TENANT_SUFFIX[tenant_id]
    label, address, tax_id = DEMO_DATA[suffix]
    customer, installation = demo_id(1, suffix), demo_id(2, suffix)
    # Sin destino en ON CONFLICT: también cubre un NIF ficticio ya usado por otra fila.
    conn.execute(
        text(
            "INSERT INTO customer (id, tenant_id, type, name, tax_id, report_language) "
            "VALUES (:i, :t, 'company', :n, :x, 'es') ON CONFLICT DO NOTHING"
        ),
        {"i": customer, "t": tenant_id, "n": f"Cliente Demo {label}", "x": tax_id},
    )
    conn.execute(
        text(
            "INSERT INTO installation (id, tenant_id, customer_id, name, address_line, "
            "building_use) VALUES (:i, :t, :c, :n, :a, 'commercial') ON CONFLICT (id) DO NOTHING"
        ),
        {
            "i": installation,
            "t": tenant_id,
            "c": customer,
            "n": f"Instalación Demo {label}",
            "a": address,
        },
    )
    for kind, typology, brand, model in (
        (3, "wall_split", "Marca Demo", "Modelo 1"),
        (4, "ducted", "Marca Demo", "Modelo 2"),
    ):
        conn.execute(
            text(
                "INSERT INTO equipment (id, tenant_id, installation_id, typology, brand, model) "
                "VALUES (:i, :t, :n, :y, :b, :m) ON CONFLICT (id) DO NOTHING"
            ),
            {
                "i": demo_id(kind, suffix),
                "t": tenant_id,
                "n": installation,
                "y": typology,
                "b": brand,
                "m": model,
            },
        )


def seed(url: URL, passwords: Mapping[str, str], *, reset: bool = False) -> SeedResult:
    """Crea lo que falta. Con `reset`, restablece los usuarios de las dos empresas demo.

    Restablecer = nuevo hash Argon2id, contador de fallos a 0, sin bloqueo y sesiones vivas
    revocadas. No cambia active, roles, nombre ni empresa. La lista de emails es cerrada:
    solo los de TENANTS, con sus dominios @demo-a.test y @demo-b.test.
    """
    result = SeedResult()
    engine = create_engine(url, hide_parameters=True)
    try:
        for tenant_id, name, tax_id, domain in TENANTS:
            with engine.begin() as conn:
                conn.execute(
                    text("SELECT set_config('app.tenant_id', :t, true)"), {"t": str(tenant_id)}
                )
                conn.execute(
                    text(
                        "INSERT INTO tenant (id, name, tax_id) VALUES (:i, :n, :x) "
                        "ON CONFLICT (id) DO NOTHING"
                    ),
                    {"i": tenant_id, "n": name, "x": tax_id},
                )
                _seed_demo_data(conn, tenant_id)
                for local, user_name, roles, active, var in USERS:
                    email = f"{local}@{domain}"
                    found = conn.execute(
                        text("SELECT id FROM app_user WHERE lower(email) = :e"), {"e": email}
                    ).first()
                    if found is None:
                        conn.execute(
                            text(
                                "INSERT INTO app_user (id, tenant_id, name, email, password_hash, "
                                "active, roles, language, pressure_unit) VALUES (:i, :t, :n, :e, "
                                ":p, :a, CAST(:r AS text[]), 'es', 'bar')"
                            ),
                            {
                                "i": uuid.uuid4(),
                                "t": tenant_id,
                                "n": user_name,
                                "e": email,
                                "p": hash_password(passwords[var]),
                                "a": active,
                                "r": roles,
                            },
                        )
                        result.created += 1
                    elif not reset:
                        result.unchanged += 1  # no se calcula el hash si no hace falta
                    else:
                        conn.execute(
                            text(
                                "UPDATE app_user SET password_hash = :p, failed_login_count = 0, "
                                "locked_until = NULL WHERE id = :i AND tenant_id = :t"
                            ),
                            {"p": hash_password(passwords[var]), "i": found.id, "t": tenant_id},
                        )
                        conn.execute(
                            text(
                                "UPDATE auth_session SET revoked_at = now() "
                                "WHERE user_id = :i AND tenant_id = :t AND revoked_at IS NULL"
                            ),
                            {"i": found.id, "t": tenant_id},
                        )
                        result.reset += 1
    finally:
        engine.dispose()
    return result


def main(
    env: Mapping[str, str] | None = None,
    url: URL | None = None,
    argv: Sequence[str] | None = None,
) -> None:
    parser = argparse.ArgumentParser(description="Datos ficticios de desarrollo (solo local).")
    parser.add_argument(
        "--reset",
        action="store_true",
        help="restablece contraseña, bloqueo y sesiones de los usuarios demo",
    )
    args = parser.parse_args(sys.argv[1:] if argv is None else argv)
    if env is None:
        # Settings lee el entorno del proceso y el .env de la raíz.
        from aeris.config import get_settings

        settings = get_settings()
        env = {
            "AERIS_ENV": settings.aeris_env,
            "SEED_PASSWORD_ADMIN": settings.seed_password_admin.get_secret_value(),
            "SEED_PASSWORD_MANAGER": settings.seed_password_manager.get_secret_value(),
            "SEED_PASSWORD_TECHNICIAN": settings.seed_password_technician.get_secret_value(),
        }
        url = settings.migrations_database_url
    url, passwords = check_environment(env, url, os.environ)
    result = seed(url, passwords, reset=args.reset)
    print(
        f"Creados: {result.created}. Ya existían sin cambios: {result.unchanged}. "
        f"Restablecidos: {result.reset}."
    )
    if result.unchanged:
        print(
            "Esos usuarios conservan su contraseña y bloqueo anteriores. "
            "Ejecuta de nuevo con --reset para restablecerlos."
        )
    else:
        print("Datos ficticios listos.")


if __name__ == "__main__":
    main()
