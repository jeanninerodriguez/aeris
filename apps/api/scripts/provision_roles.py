"""Crea (o actualiza) los roles de la base de datos de Aeris. Idempotente.

Se ejecuta UNA vez por base de datos con el superusuario del contenedor (POSTGRES_USER) y de
nuevo tras recrear los volúmenes. Ningún rol de aplicación ni de migraciones es superusuario.

    cd apps/api && uv run python scripts/provision_roles.py

Lee del entorno (o del .env de la raíz): POSTGRES_*, AERIS_OWNER_PASSWORD y AERIS_APP_PASSWORD.
Los nombres de rol son fijos y la migración 0001 depende de ellos.
"""

import sys

import psycopg
from psycopg import sql

OWNER_ROLE = "aeris_owner"
APP_ROLE = "aeris_app"
AUTH_ROLE = "aeris_auth"

_LOGIN_ATTRS = "LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION"


def _role_exists(cur: psycopg.Cursor[tuple[object, ...]], name: str) -> bool:
    cur.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", (name,))
    return cur.fetchone() is not None


def _upsert_login_role(cur: psycopg.Cursor[tuple[object, ...]], name: str, password: str) -> None:
    verb = "ALTER" if _role_exists(cur, name) else "CREATE"
    cur.execute(
        sql.SQL("{} ROLE {} {} PASSWORD {}").format(
            sql.SQL(verb), sql.Identifier(name), sql.SQL(_LOGIN_ATTRS), sql.Literal(password)
        )
    )


def provision(admin_conninfo: str, owner_password: str, app_password: str) -> None:
    """Aprovisiona los roles en la base de datos de `admin_conninfo`."""
    if not owner_password or not app_password:
        raise ValueError("Faltan AERIS_OWNER_PASSWORD o AERIS_APP_PASSWORD.")
    with psycopg.connect(admin_conninfo, autocommit=True) as conn, conn.cursor() as cur:
        cur.execute("SELECT current_database()")
        row = cur.fetchone()
        assert row is not None
        database = str(row[0])

        _upsert_login_role(cur, OWNER_ROLE, owner_password)
        _upsert_login_role(cur, APP_ROLE, app_password)
        if not _role_exists(cur, AUTH_ROLE):
            cur.execute(
                sql.SQL("CREATE ROLE {} NOLOGIN NOSUPERUSER NOBYPASSRLS").format(
                    sql.Identifier(AUTH_ROLE)
                )
            )
        # aeris_owner puede hacer SET ROLE a aeris_auth (para crear login_lookup), sin heredar.
        cur.execute(
            sql.SQL("GRANT {} TO {} WITH SET TRUE, INHERIT FALSE").format(
                sql.Identifier(AUTH_ROLE), sql.Identifier(OWNER_ROLE)
            )
        )
        # Solo los tres roles se conectan a esta base de datos.
        cur.execute(
            sql.SQL("REVOKE CONNECT ON DATABASE {} FROM PUBLIC").format(sql.Identifier(database))
        )
        # Nadie crea tablas temporales (el PUBLIC por defecto sí puede): el código de login
        # fija search_path = pg_catalog, pg_temp y no debe haber objetos ocultos en pg_temp.
        cur.execute(
            sql.SQL("REVOKE TEMPORARY ON DATABASE {} FROM PUBLIC").format(sql.Identifier(database))
        )
        for role in (OWNER_ROLE, APP_ROLE):
            cur.execute(
                sql.SQL("GRANT CONNECT ON DATABASE {} TO {}").format(
                    sql.Identifier(database), sql.Identifier(role)
                )
            )
        cur.execute(sql.SQL("ALTER SCHEMA public OWNER TO {}").format(sql.Identifier(OWNER_ROLE)))


def main() -> int:
    from aeris.config import get_settings

    settings = get_settings()
    admin = settings.admin_database_url.set(drivername="postgresql")
    try:
        provision(
            admin.render_as_string(hide_password=False),
            settings.aeris_owner_password.get_secret_value(),
            settings.aeris_app_password.get_secret_value(),
        )
    except (ValueError, psycopg.Error) as exc:
        # No se imprime la cadena de conexión: contiene la contraseña.
        print(f"No se pudo aprovisionar los roles: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 1
    print(f"Roles {OWNER_ROLE}, {APP_ROLE} y {AUTH_ROLE} listos en {settings.postgres_db}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
