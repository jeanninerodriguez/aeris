"""Fixtures con PostgreSQL real (testcontainers, misma imagen que infra/docker-compose.yml).

Los tests no tocan la base de datos de desarrollo. Necesitan acceso al socket de Docker.
"""

import secrets
import sys
import uuid
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import URL, Engine, create_engine, text
from sqlalchemy.orm import Session, sessionmaker
from testcontainers.community.postgres import PostgresContainer

API_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API_DIR / "scripts"))

import provision_roles  # noqa: E402  (scripts/ no es un paquete)

POSTGRES_IMAGE = "postgres:17.6-alpine"


@dataclass(frozen=True)
class Cluster:
    host: str
    port: int
    superuser: str
    superuser_password: str
    owner_password: str
    app_password: str

    def url(self, user: str, password: str, database: str) -> URL:
        return URL.create(
            "postgresql+psycopg",
            username=user,
            password=password,
            host=self.host,
            port=self.port,
            database=database,
        )

    def admin(self, database: str) -> URL:
        return self.url(self.superuser, self.superuser_password, database)

    def owner(self, database: str) -> URL:
        return self.url("aeris_owner", self.owner_password, database)

    def app(self, database: str) -> URL:
        return self.url("aeris_app", self.app_password, database)


@dataclass(frozen=True)
class MigratedDb:
    cluster: Cluster
    database: str

    @property
    def admin_url(self) -> URL:
        return self.cluster.admin(self.database)

    @property
    def owner_url(self) -> URL:
        return self.cluster.owner(self.database)

    @property
    def app_url(self) -> URL:
        return self.cluster.app(self.database)


def alembic_config(url: URL) -> Config:
    config = Config(str(API_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(API_DIR / "migrations"))
    config.attributes["database_url"] = url
    return config


def new_database(cluster: Cluster, *, migrate: bool) -> MigratedDb:
    """Crea una base de datos vacía, aprovisiona los roles y (opcional) migra a head."""
    name = f"t_{uuid.uuid4().hex[:12]}"
    with psycopg.connect(
        cluster.admin("postgres").set(drivername="postgresql").render_as_string(False),
        autocommit=True,
    ) as conn:
        conn.execute(f'CREATE DATABASE "{name}"')
    provision_roles.provision(
        cluster.admin(name).set(drivername="postgresql").render_as_string(False),
        cluster.owner_password,
        cluster.app_password,
    )
    db = MigratedDb(cluster, name)
    if migrate:
        command.upgrade(alembic_config(db.owner_url), "head")
    return db


@pytest.fixture(scope="session")
def cluster() -> Iterator[Cluster]:
    with PostgresContainer(POSTGRES_IMAGE, username="test_admin", dbname="postgres") as pg:
        yield Cluster(
            host=pg.get_container_host_ip(),
            port=int(pg.get_exposed_port(5432)),
            superuser="test_admin",
            superuser_password=pg.password,
            owner_password=secrets.token_urlsafe(24),
            app_password=secrets.token_urlsafe(24),
        )


@pytest.fixture
def empty_db(cluster: Cluster) -> MigratedDb:
    return new_database(cluster, migrate=False)


@pytest.fixture(scope="module")
def migrated_db(cluster: Cluster) -> MigratedDb:
    return new_database(cluster, migrate=True)


@pytest.fixture
def app_engine(migrated_db: MigratedDb) -> Iterator[Engine]:
    engine = create_engine(migrated_db.app_url)
    yield engine
    engine.dispose()


# ---- Empresas A y B para los tests HTTP de customers, installations y equipment

TENANT_A = "00000000-0000-0000-0000-0000000000a1"
TENANT_B = "00000000-0000-0000-0000-0000000000b2"


@pytest.fixture(scope="module")
def tdb(migrated_db: MigratedDb) -> MigratedDb:
    admin = create_engine(migrated_db.admin_url)
    with admin.begin() as conn:
        for tenant, tax, name in (
            (TENANT_A, "TAX-A1", "Empresa A"),
            (TENANT_B, "TAX-B2", "Empresa B"),
        ):
            conn.execute(
                text("INSERT INTO tenant (id, name, tax_id) VALUES (:t, :n, :x)"),
                {"t": tenant, "n": name, "x": tax},
            )
    admin.dispose()
    return migrated_db


@pytest.fixture(scope="module")
def tadmin(tdb: MigratedDb) -> Iterator[Engine]:
    engine = create_engine(tdb.admin_url)
    yield engine
    engine.dispose()


@pytest.fixture(scope="module")
def tfactory(tdb: MigratedDb) -> Iterator[sessionmaker[Session]]:
    engine = create_engine(tdb.app_url)
    yield sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    engine.dispose()


@pytest.fixture
def api(tfactory: sessionmaker[Session]) -> Iterator[TestClient]:
    from tests.test_auth_http import make_client  # import tardío: evita un ciclo con conftest

    with make_client(tfactory) as client:
        yield client
