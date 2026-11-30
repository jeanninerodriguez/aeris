"""Datos de demo de V0: una empresa ficticia nueva, con sus usuarios y cinco OT. Solo para local.

    cd apps/api
    uv run --env-file ../../.env python scripts/seed_demo.py
    AERIS_DEMO_VARIANT=2 uv run --env-file ../../.env python scripts/seed_demo.py

Variables: AERIS_DEMO_MANAGER_PASSWORD y AERIS_DEMO_TECH_PASSWORD (mínimo 10 caracteres). Se leen
SOLO del entorno del proceso y nunca se imprimen; por eso hace falta `--env-file` (o exportarlas en
la terminal): Settings lee el .env, pero no lo vuelca en el entorno. El resto de la configuración
es la de la API (AERIS_ENV=local, POSTGRES_*, AERIS_OWNER_*, AERIS_APP_*, S3_*).

Variante: AERIS_DEMO_VARIANT (opcional, un dígito del 1 al 9; 1 si no está definida) permite crear
otra empresa de demo sin tocar las anteriores. La 1 es DEMO-OVIEDO-0001, con gerente@ y
tecnico@demo-oviedo.test; la N > 1 es DEMO-OVIEDO-000N, con gerente@ y tecnico@demo-oviedo-N.test.
El nombre de la empresa, las contraseñas y el resto de los datos no cambian. También se lee solo
del entorno del proceso.

Antes de conectar, seed_guard.py exige que el host de PostgreSQL (POSTGRES_HOST) sea localhost,
127.0.0.1, ::1 o postgres; que las URL no lleven parámetros y que el entorno no tenga PGHOSTADDR ni
PGSERVICE; y que ninguna de las dos contraseñas esté vacía, en blanco o con el valor de ejemplo de
.env.example. No hay forma de saltarse estas comprobaciones. S3_ENDPOINT_URL debe ser de loopback.

Requisitos: PostgreSQL y Garage en marcha y migraciones al día. No hace falta arrancar la API.

Qué crea: la empresa «Climatización Demo Oviedo», un gerente y un técnico, 1 cliente,
1 instalación, 3 splits y 5 OT preventivas (1 finalizada con su informe, 2 pendientes de
aprobación y 2 asignadas), todas con la fecha de hoy en Madrid. La empresa y los usuarios se
insertan por SQL como aeris_owner (no hay servicio para ellos), en una sola transacción; todo lo
demás pasa por la API en proceso, con sus validaciones, permisos, auditoría y generador de informes.

Fotos: las tres primeras JPG distintas de seed_assets/photos/ por orden alfabético (sin distinguir
mayúsculas), sin contar las que empiezan por «istock». Se reducen en memoria como haría el móvil;
los archivos originales no se modifican.

Si la empresa de la variante elegida ya existe no escribe nada y muestra el recuento: sale bien si
tiene exactamente 1 OT finalizada, 2 pendientes de aprobación y 2 asignadas, y con error en
cualquier otro caso (incompleta o ya usada). No hay reinicio ni borrados de datos. Si algo falla a
medias, avisa y se detiene sin limpiar nada. El único objeto que borra es el temporal que crea para
comprobar el almacenamiento (bajo `_seed_check/`).
"""

import argparse
import base64
import hashlib
import io
import ipaddress
import logging
import os
import sys
import uuid
import warnings
from collections.abc import Iterator, Mapping, Sequence
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import UTC, date, datetime, time
from pathlib import Path
from typing import TYPE_CHECKING, Any
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from PIL import Image, ImageDraw, ImageOps
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

import seed_guard
from aeris.auth.passwords import MIN_PASSWORD_LENGTH, hash_password
from aeris.checklists.templates import ChecklistTemplate, current_template
from aeris.config import Settings, get_settings
from aeris.evidence.image import MAX_PHOTO_BYTES, sanitize_jpeg
from aeris.signatures.image import decode_signature_image

if TYPE_CHECKING:
    from fastapi.testclient import TestClient

API_DIR = Path(__file__).resolve().parents[1]
PHOTOS_DIR = API_DIR / "seed_assets" / "photos"
API_PREFIX = "/api/v1"
BASE_URL = "https://testserver"  # en proceso; https porque las cookies de sesión son Secure
MADRID = ZoneInfo("Europe/Madrid")
# La sesión caduca a las 23:59: no se empieza justo antes (quedaría a medias).
LATEST_START = time(23, 50)

PASSWORD_VARS = ("AERIS_DEMO_MANAGER_PASSWORD", "AERIS_DEMO_TECH_PASSWORD")
MAX_PASSWORD_LENGTH = 1024  # el tope del cuerpo del login

# ---- Datos ficticios

VARIANT_VAR = "AERIS_DEMO_VARIANT"
VALID_VARIANTS = tuple("123456789")
TENANT_NAME = "Climatización Demo Oviedo"
# Id de la empresa de la variante 1. La variante N suma N-1 al penúltimo byte (…01d3, …02d3).
BASE_TENANT_ID = uuid.UUID("00000000-0000-4000-8000-0000000000d3")

CUSTOMER = {
    "type": "company",
    "name": "Comunidad Ficticia Demo Oviedo",
    "tax_id": "DEMO-CLI-OVD",
    "contact_name": "Contacto Ficticio",
    "report_language": "es",
}
INSTALLATION = {
    "name": "Oficinas Demo",
    "address_line": "Calle Inventada de la Demo, 123, 2.º A",
    "postal_code": "33001",
    "city": "Oviedo",
    "province": "Asturias",
    "building_use": "commercial",
}
# (modelo, ubicación, número de serie)
EQUIPMENT = (
    ("Split Demo 25", "Recepción", "DEMO-SN-001"),
    ("Split Demo 35", "Despacho 1", "DEMO-SN-002"),
    ("Split Demo 50", "Sala de reuniones", "DEMO-SN-003"),
)
WORK_ORDER_DESCRIPTION = "Revisión preventiva (datos de demo)"
SIGNER_NAME = "Firmante Ficticio"
SIGNER_ROLE = "Titular (demo)"
# Ítem que se responde «no aplica»; el resto, «ok».
NOT_APPLICABLE_ITEM = "condensate_pump"


@dataclass(frozen=True)
class Measurements:
    supply_air_temp_c: float  # inyección, °C
    return_air_temp_c: float  # retorno, °C
    air_speed_ms: float


@dataclass(frozen=True)
class DemoWorkOrder:
    label: str
    equipment: int  # posición en EQUIPMENT
    final_status: str  # completed, pending_approval o assigned
    measurements: Measurements | None  # None: sin empezar


# PENDIENTE DE REVISAR CON EL TÉCNICO: los valores de velocidad del aire (air_speed_ms) están
# aceptados para la demo, pero el técnico experto no los ha revisado.
WORK_ORDERS = (
    DemoWorkOrder("finalizada", 0, "completed", Measurements(12.4, 24.2, 2.5)),
    DemoWorkOrder("pendiente (ensayo)", 1, "pending_approval", Measurements(11.8, 23.6, 2.3)),
    DemoWorkOrder("pendiente (demo)", 2, "pending_approval", Measurements(13.1, 24.8, 2.7)),
    DemoWorkOrder("asignada (móvil)", 0, "assigned", None),
    DemoWorkOrder("asignada (demo)", 1, "assigned", None),
)
EXPECTED_STATUSES = {"completed": 1, "pending_approval": 2, "assigned": 2}

# Tablas del recuento (todas las de negocio, con `tenant_id`; en `tenant` es `id`).
COUNTED_TABLES = (
    "tenant",
    "app_user",
    "credential",
    "auth_session",
    "customer",
    "installation",
    "equipment",
    "work_order",
    "wo_equipment",
    "wo_checklist",
    "wo_checklist_answer",
    "wo_signature",
    "wo_photo",
    "wo_report",
    "audit_log",
    "sync_operation",
)

# ---- Fotos

PHOTOS_NEEDED = 3
EXCLUDED_PREFIX = "istock"
PHOTO_TARGET_BYTES = 300_000  # como el móvil (~300 KB); la API admite hasta MAX_PHOTO_BYTES
PHOTO_SIDES = (1600, 1280, 1024)
PHOTO_QUALITIES = (85, 75, 65, 55)
# Originales locales de cámara: pueden superar el tope global de píxeles que fija reports.images.
MAX_SOURCE_PIXELS = 120_000_000


class DemoError(Exception):
    """Fallo con un mensaje que se puede mostrar: sin secretos, URL ni valores recibidos."""


@dataclass(frozen=True)
class DemoVariant:
    """Lo que distingue a una empresa de demo de otra: todo lo único en toda la base de datos."""

    number: int

    @property
    def tenant_id(self) -> uuid.UUID:
        return uuid.UUID(int=BASE_TENANT_ID.int + ((self.number - 1) << 8))

    @property
    def tax_id(self) -> str:
        return f"DEMO-OVIEDO-000{self.number}"

    @property
    def email_domain(self) -> str:
        suffix = "" if self.number == 1 else f"-{self.number}"
        return f"demo-oviedo{suffix}.test"

    @property
    def manager_email(self) -> str:
        return f"gerente@{self.email_domain}"

    @property
    def technician_email(self) -> str:
        return f"tecnico@{self.email_domain}"

    @property
    def users(self) -> tuple[tuple[str, str, list[str], str], ...]:
        """(email, nombre, roles, variable de contraseña)"""
        return (
            (self.manager_email, "Gerente Demo", ["manager"], PASSWORD_VARS[0]),
            (self.technician_email, "Técnico Demo", ["technician"], PASSWORD_VARS[1]),
        )


@dataclass(frozen=True)
class Photo:
    name: str
    data: bytes


@dataclass(frozen=True)
class DemoState:
    counts: dict[str, int]
    statuses: dict[str, int]

    @property
    def complete(self) -> bool:
        return self.statuses == EXPECTED_STATUSES


# ------------------------------------------------------------ entorno


def is_loopback_host(host: str) -> bool:
    if host == "localhost":
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


def parse_variant(env: Mapping[str, str]) -> DemoVariant:
    """Variante pedida: la 1 si no está definida; si lo está, exactamente un dígito del 1 al 9."""
    raw = env.get(VARIANT_VAR)
    if raw is None:
        return DemoVariant(1)
    if raw not in VALID_VARIANTS:
        raise DemoError(
            f"{VARIANT_VAR} debe ser un solo dígito del 1 al 9, sin espacios, signos ni ceros "
            "delante (o no estar definida, que equivale a 1). No se ha escrito nada."
        )
    return DemoVariant(int(raw))


def load_settings() -> Settings:
    try:
        return get_settings()
    except Exception as exc:  # el texto de la validación puede citar valores
        raise DemoError(f"Configuración no válida ({type(exc).__name__}).") from None


def check_environment(settings: Settings, env: Mapping[str, str]) -> dict[str, str]:
    """Valida entorno, destinos y contraseñas; devuelve las contraseñas por nombre de variable."""
    if settings.aeris_env != "local":
        raise DemoError("Este script solo se ejecuta con AERIS_ENV=local.")
    if not settings.s3_endpoint_url or not settings.s3_bucket:
        raise DemoError("Faltan S3_ENDPOINT_URL o S3_BUCKET.")
    if not is_loopback_host(urlsplit(settings.s3_endpoint_url).hostname or ""):
        raise DemoError("S3_ENDPOINT_URL debe ser local (127.0.0.1, ::1 o localhost).")
    # El cliente en proceso usa https://testserver: otro dominio o ruta dejaría las cookies sin
    # enviar y el login fallaría con la empresa ya creada.
    if settings.cookie_domain or settings.cookie_path != "/":
        raise DemoError("Ejecuta el script sin COOKIE_DOMAIN y con COOKIE_PATH=/.")
    missing = [name for name in PASSWORD_VARS if not env.get(name)]
    if missing:
        raise DemoError(
            f"Faltan variables de entorno: {', '.join(missing)}. Ejecuta con "
            "`uv run --env-file ../../.env python scripts/seed_demo.py` o expórtalas."
        )
    passwords = {name: env[name] for name in PASSWORD_VARS}
    try:
        # os.environ y no `env`: es el entorno que lee libpq.
        seed_guard.check_seed_targets(
            [settings.migrations_database_url, settings.database_url], passwords, os.environ
        )
    except seed_guard.SeedGuardError as exc:
        raise DemoError(str(exc)) from None
    wrong = [
        name
        for name in PASSWORD_VARS
        if not MIN_PASSWORD_LENGTH <= len(env[name]) <= MAX_PASSWORD_LENGTH
    ]
    if wrong:
        raise DemoError(
            f"{', '.join(wrong)}: entre {MIN_PASSWORD_LENGTH} y {MAX_PASSWORD_LENGTH} caracteres."
        )
    return passwords


def check_start_time(now: datetime) -> None:
    if now.astimezone(MADRID).time() >= LATEST_START:
        raise DemoError(
            "Son más de las 23:50 en Madrid: la sesión caduca a las 23:59 y la fecha de «hoy» "
            "cambiaría. Ejecútalo después de medianoche."
        )


# ------------------------------------------------------------ base de datos


def check_database(owner: Engine, app: Engine) -> None:
    """PostgreSQL responde con los dos roles y las migraciones están al día."""
    from alembic.config import Config
    from alembic.script import ScriptDirectory

    for role, engine in (("de migraciones (AERIS_OWNER_*)", owner), ("de la API", app)):
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
        except SQLAlchemyError as exc:
            raise DemoError(
                f"PostgreSQL no responde con el rol {role} ({type(exc).__name__}). "
                "¿Está en marcha y bien configurado el .env?"
            ) from None
    config = Config(str(API_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(API_DIR / "migrations"))
    head = ScriptDirectory.from_config(config).get_current_head()
    try:
        with owner.connect() as conn:
            applied = list(conn.execute(text("SELECT version_num FROM alembic_version")).scalars())
    except SQLAlchemyError as exc:
        raise DemoError(f"No se pudo leer la versión del esquema ({type(exc).__name__}).") from None
    if applied != [head]:
        raise DemoError(f"Las migraciones no están al día (se espera la revisión {head}).")


def read_state(owner: Engine, variant: DemoVariant) -> DemoState | None:
    """Recuento de la empresa de demo de la variante, o None si no existe. Solo lee.

    RLS cubre también a aeris_owner: sin fijar app.tenant_id no vería ni la fila de la empresa.
    """
    params = {"t": str(variant.tenant_id)}
    with owner.connect() as conn:
        conn.execute(text("SELECT set_config('app.tenant_id', :t, true)"), params)
        tax_id = conn.execute(text("SELECT tax_id FROM tenant WHERE id = :t"), params).scalar()
        if tax_id is None:
            return None
        if tax_id != variant.tax_id:
            raise DemoError(
                f"El identificador reservado para {variant.tax_id} pertenece a otra empresa. "
                "No se toca."
            )
        counts = {}
        for table in COUNTED_TABLES:
            column = "id" if table == "tenant" else "tenant_id"
            query = f"SELECT count(*) FROM {table} WHERE {column} = :t"  # noqa: S608 (lista fija)
            counts[table] = int(conn.execute(text(query), params).scalar_one())
        rows = conn.execute(
            text("SELECT status, count(*) FROM work_order WHERE tenant_id = :t GROUP BY status"),
            params,
        ).all()
    return DemoState(counts, {str(status): int(total) for status, total in rows})


def print_state(state: DemoState, variant: DemoVariant) -> None:
    print(f"Recuento de «{TENANT_NAME}» ({variant.tax_id}):")
    for table, total in state.counts.items():
        print(f"  {table:<22}{total:>4}")
    by_status = ", ".join(f"{k}={v}" for k, v in sorted(state.statuses.items())) or "ninguna"
    print(f"  OT por estado: {by_status}")


def create_tenant_and_users(
    owner: Engine, variant: DemoVariant, passwords: Mapping[str, str]
) -> None:
    """Empresa y usuarios en una sola transacción, como aeris_owner (único SQL de escritura)."""
    try:
        with owner.begin() as conn:
            conn.execute(
                text("SELECT set_config('app.tenant_id', :t, true)"),
                {"t": str(variant.tenant_id)},
            )
            inserted = conn.execute(
                text(
                    "INSERT INTO tenant (id, name, tax_id) VALUES (:i, :n, :x) "
                    "ON CONFLICT (id) DO NOTHING RETURNING id"
                ),
                {"i": variant.tenant_id, "n": TENANT_NAME, "x": variant.tax_id},
            ).first()
            if inserted is None:
                raise DemoError(f"Otra ejecución acaba de crear la empresa {variant.tax_id}.")
            for email, name, roles, password_var in variant.users:
                conn.execute(
                    text(
                        "INSERT INTO app_user (id, tenant_id, name, email, password_hash, "
                        "active, roles, language, pressure_unit) VALUES (:i, :t, :n, :e, :p, "
                        "true, CAST(:r AS text[]), 'es', 'bar')"
                    ),
                    {
                        "i": uuid.uuid4(),
                        "t": variant.tenant_id,
                        "n": name,
                        "e": email,
                        "p": hash_password(passwords[password_var]),
                        "r": roles,
                    },
                )
    except IntegrityError as exc:
        # Solo el nombre de la restricción: el detalle del error lleva los valores.
        constraint = getattr(getattr(exc.orig, "diag", None), "constraint_name", None)
        raise DemoError(
            f"El CIF o un email de {variant.tax_id} ya los usa otra fila ({constraint}). "
            "No se ha creado la empresa."
        ) from None


# ------------------------------------------------------------ comprobaciones previas


def candidate_photos(directory: Path) -> list[Path]:
    """JPG utilizables, en orden alfabético estable. Fuera: istock*, ocultos y Zone.Identifier."""
    if not directory.is_dir():
        raise DemoError("No existe la carpeta apps/api/seed_assets/photos/.")
    found = (
        path
        for path in directory.iterdir()
        if path.is_file()
        and path.suffix.lower() in (".jpg", ".jpeg")
        and not path.name.startswith(".")
        and not path.name.lower().startswith(EXCLUDED_PREFIX)
    )
    return sorted(found, key=lambda path: (path.name.casefold(), path.name))


@contextmanager
def _large_local_images() -> Iterator[None]:
    """Sube el tope de píxeles de Pillow solo mientras se abren los originales locales."""
    previous = Image.MAX_IMAGE_PIXELS
    Image.MAX_IMAGE_PIXELS = MAX_SOURCE_PIXELS
    try:
        yield
    finally:
        Image.MAX_IMAGE_PIXELS = previous


def reduce_photo(path: Path) -> bytes:
    """Copia reducida en memoria, orientada y sin metadatos, válida para la API."""
    try:
        with _large_local_images(), Image.open(path, formats=["JPEG"]) as source:
            upright = ImageOps.exif_transpose(source).convert("RGB")
    except Exception as exc:
        raise DemoError(f"No se pudo leer la foto {path.name} ({type(exc).__name__}).") from None
    for side in PHOTO_SIDES:
        resized = upright.copy()
        resized.thumbnail((side, side), Image.Resampling.LANCZOS)
        resized.info.clear()  # sin EXIF, perfil de color ni comentarios
        for quality in PHOTO_QUALITIES:
            out = io.BytesIO()
            resized.save(out, "JPEG", quality=quality, optimize=True)
            data = out.getvalue()
            if len(data) <= min(PHOTO_TARGET_BYTES, MAX_PHOTO_BYTES):
                return sanitize_jpeg(data).data
    raise DemoError(f"La foto {path.name} no se puede reducir lo suficiente.")


def prepare_photos(directory: Path) -> list[Photo]:
    """Las PHOTOS_NEEDED primeras candidatas de contenido distinto (la API no repite fotos)."""
    photos: list[Photo] = []
    seen: set[str] = set()
    for path in candidate_photos(directory):
        data = reduce_photo(path)
        digest = hashlib.sha256(data).hexdigest()
        if digest in seen:
            continue
        seen.add(digest)
        photos.append(Photo(path.name, data))
        if len(photos) == PHOTOS_NEEDED:
            return photos
    raise DemoError(
        f"Hacen falta {PHOTOS_NEEDED} fotos JPG distintas en apps/api/seed_assets/photos/ "
        f"(sin contar las que empiezan por «{EXCLUDED_PREFIX}»); hay {len(photos)}."
    )


def signature_png() -> bytes:
    """Un trazo inventado sobre blanco."""
    image = Image.new("RGB", (600, 200), "white")
    stroke = [(40, 130), (95, 60), (130, 150), (185, 85), (230, 135), (300, 95), (350, 130)]
    stroke += [(430, 70), (470, 140), (560, 105)]
    ImageDraw.Draw(image).line(stroke, fill="black", width=5, joint="curve")
    out = io.BytesIO()
    image.save(out, "PNG", optimize=True)
    return out.getvalue()


def signature_base64() -> str:
    encoded = base64.b64encode(signature_png()).decode("ascii")
    decode_signature_image(encoded)  # la misma validación que hará la API
    return encoded


def checklist_answers(template: ChecklistTemplate) -> list[dict[str, str]]:
    return [
        {
            "item_code": item.code,
            "result": "na"
            if item.code == NOT_APPLICABLE_ITEM and item.response_type == "ok_incidencia_na"
            else "ok",
        }
        for item in template.items
    ]


def check_report_engine(photos: Sequence[Photo], png: bytes, tax_id: str) -> None:
    """Genera en memoria un PDF de prueba: si faltan Pango, fuentes o logo, falla ahora."""
    try:
        from aeris.reports.images import recode_photo, recode_signature
        from aeris.reports.model import (
            CompanyData,
            CustomerData,
            InstallationData,
            PhotoData,
            ReportData,
            ReportImages,
            SignatureData,
        )
        from aeris.reports.service import get_report_renderer

        now = datetime.now(UTC)
        ids = [uuid.uuid4() for _ in photos]
        hashes = [hashlib.sha256(photo.data).hexdigest() for photo in photos]
        recoded = {
            photo_id: recode_photo(photo.data, expected_sha256=digest, image_id=photo_id)
            for photo_id, photo, digest in zip(ids, photos, hashes, strict=True)
        }
        signature = recode_signature(png, image_id=uuid.uuid4())
        if signature is None or any(blob is None for blob in recoded.values()):
            raise DemoError("Una foto o la firma no se pueden incluir en el informe.")
        sample = ReportData(
            work_order_id=uuid.uuid4(),
            work_order_type="preventive",
            scheduled_date=now.date(),
            started_at=now,
            submitted_at=now,
            company=CompanyData(name=TENANT_NAME, tax_id=tax_id),
            customer=CustomerData(name=CUSTOMER["name"], tax_id=None, contact_name=None),
            installation=InstallationData(
                name=INSTALLATION["name"],
                address_line=INSTALLATION["address_line"],
                postal_code=INSTALLATION["postal_code"],
                city=INSTALLATION["city"],
            ),
            equipment=(),
            technician_name="Técnico Demo",
            checklist=(),
            measurements=(),
            photos=tuple(
                PhotoData(photo_id, now, digest)
                for photo_id, digest in zip(ids, hashes, strict=True)
            ),
            signature=SignatureData(SIGNER_NAME, SIGNER_ROLE, now, "0" * 64),
            approver_name="Gerente Demo",
            approved_at=now,
            changed_after_signature=False,
        )
        pdf = get_report_renderer()(sample, ReportImages(photos=recoded, signature=signature))
    except DemoError:
        raise
    except Exception as exc:
        raise DemoError(f"El generador de informes no funciona ({type(exc).__name__}).") from None
    if not pdf.startswith(b"%PDF"):
        raise DemoError("El generador de informes no ha devuelto un PDF.")


def check_storage(settings: Settings) -> None:
    """Guarda, lee y borra un objeto temporal propio. Solo se borra la clave recién creada."""
    from aeris.evidence.storage import StorageError, build_s3_storage

    storage = build_s3_storage(settings)
    key = f"_seed_check/{uuid.uuid4()}"
    content = uuid.uuid4().bytes
    try:
        storage.put(key, content, "application/octet-stream")
    except StorageError:
        raise DemoError(
            "El almacenamiento (Garage) no responde o rechaza la escritura. ¿Está en marcha y "
            "se ha ejecutado infra/scripts/init-storage.sh?"
        ) from None
    try:
        matches = storage.get(key) == content
    except StorageError:
        matches = False
    finally:
        try:
            storage.delete(key)
        except StorageError:
            print(f"Aviso: no se pudo borrar el objeto temporal {key}.", file=sys.stderr)
    if not matches:
        raise DemoError("El almacenamiento (Garage) no devuelve lo que se guarda.")


# ------------------------------------------------------------ API en proceso


def error_summary(response: Any) -> str:
    """Código de error y, en un 422, los campos. Nunca el cuerpo ni los valores."""
    try:
        error = response.json()["error"]
        summary = str(error["code"])
        if fields := error.get("fields"):
            summary += " en " + ", ".join(".".join(field["loc"]) for field in fields)
    except (ValueError, KeyError, TypeError, AttributeError):
        return "respuesta sin el formato de error esperado"
    return summary


@dataclass
class ApiUser:
    """Un cliente en proceso con su propia sesión; añade la cabecera CSRF al escribir."""

    client: "TestClient"
    csrf_cookie: str
    csrf_header: str

    def call(self, step: str, method: str, path: str, expected: int, **kwargs: Any) -> Any:
        headers = {}
        if method != "GET":
            headers[self.csrf_header] = self.client.cookies.get(self.csrf_cookie) or ""
        response = self.client.request(method, API_PREFIX + path, headers=headers, **kwargs)
        if response.status_code != expected:
            raise DemoError(f"{step}: HTTP {response.status_code}, {error_summary(response)}.")
        return response.json() if response.content else None

    def login(self, email: str, password: str) -> str:
        body = self.call(
            f"inicio de sesión de {email}",
            "POST",
            "/auth/login",
            200,
            json={"email": email, "password": password},
        )
        return str(body["user"]["id"])

    def logout(self) -> None:
        self.call("cierre de sesión", "POST", "/auth/logout", 204)


def _expect_status(step: str, body: Any, status: str) -> None:
    if body["status"] != status:
        raise DemoError(f"{step}: la OT no ha quedado en {status}.")


def create_site(manager: ApiUser) -> tuple[str, list[str]]:
    """Cliente, instalación y equipos. Devuelve (instalación, equipos en el orden de EQUIPMENT)."""
    customer = manager.call("alta del cliente", "POST", "/customers", 201, json=CUSTOMER)
    installation = manager.call(
        "alta de la instalación",
        "POST",
        "/installations",
        201,
        json={**INSTALLATION, "customer_id": customer["id"]},
    )
    equipment = []
    for model, location, serial in EQUIPMENT:
        created = manager.call(
            f"alta del equipo {model}",
            "POST",
            "/equipment",
            201,
            json={
                "installation_id": installation["id"],
                "typology": "wall_split",
                "brand": "Marca Ficticia",
                "model": model,
                "serial_number": serial,
                "location": location,
                "periodicity_months": 6,
            },
        )
        equipment.append(str(created["id"]))
    return str(installation["id"]), equipment


def execute_work_order(
    technician: ApiUser,
    work_order_id: str,
    label: str,
    measurements: Measurements,
    answers: Sequence[Mapping[str, str]],
    photos: Sequence[Photo],
    signature: str,
) -> None:
    """El recorrido del técnico: empezar, checklist y mediciones, fotos, firma y envío."""
    path = f"/work-orders/{work_order_id}"
    body = technician.call(f"{label}: empezar", "POST", f"{path}/transitions/start", 200)
    _expect_status(f"{label}: empezar", body, "in_progress")
    technician.call(
        f"{label}: checklist",
        "PUT",
        f"{path}/checklist",
        200,
        json={
            "answers": list(answers),
            "supply_air_temp_c": measurements.supply_air_temp_c,
            "return_air_temp_c": measurements.return_air_temp_c,
            "air_speed_ms": measurements.air_speed_ms,
        },
    )
    for number, photo in enumerate(photos, start=1):
        # Sin captured_at: no se inventa una hora de móvil; la API usa la de subida.
        technician.call(
            f"{label}: foto {number}",
            "POST",
            f"{path}/photos",
            201,
            files={"file": ("foto.jpg", photo.data, "image/jpeg")},
            data={"sha256": hashlib.sha256(photo.data).hexdigest()},
        )
    technician.call(
        f"{label}: firma",
        "POST",
        f"{path}/signature",
        201,
        json={
            "signer_name": SIGNER_NAME,
            "signer_role": SIGNER_ROLE,
            "signature_png": signature,
        },
    )
    body = technician.call(f"{label}: enviar", "POST", f"{path}/transitions/submit", 200)
    _expect_status(f"{label}: enviar", body, "pending_approval")


def create_work_orders(
    manager: ApiUser,
    technician: ApiUser,
    technician_id: str,
    installation_id: str,
    equipment: Sequence[str],
    answers: Sequence[Mapping[str, str]],
    photos: Sequence[Photo],
    signature: str,
    today: date,
) -> None:
    """Cada OT llega a su estado final antes de empezar la siguiente.

    Así el reparto de EXPECTED_STATUSES solo se alcanza con la última escritura: una ejecución
    cortada a medias nunca se confunde con una demo completa.
    """
    for order in WORK_ORDERS:
        label = f"OT {order.label}"
        created = manager.call(
            f"{label}: crear",
            "POST",
            "/work-orders",
            201,
            json={
                "installation_id": installation_id,
                "type": "preventive",
                "equipment_ids": [equipment[order.equipment]],
                "involves_refrigerant": False,
                "has_checklist": True,
                "description": WORK_ORDER_DESCRIPTION,
            },
        )
        work_order_id = str(created["id"])
        path = f"/work-orders/{work_order_id}"
        body = manager.call(
            f"{label}: asignar",
            "POST",
            f"{path}/transitions/assign",
            200,
            json={"technician_id": technician_id, "scheduled_date": today.isoformat()},
        )
        _expect_status(f"{label}: asignar", body, "assigned")
        if order.measurements is not None:
            execute_work_order(
                technician,
                work_order_id,
                label,
                order.measurements,
                answers,
                photos,
                signature,
            )
        if order.final_status == "completed":
            body = manager.call(f"{label}: aprobar", "POST", f"{path}/transitions/approve", 200)
            _expect_status(f"{label}: aprobar", body, "completed")
            if not body["has_report"]:
                raise DemoError(f"{label}: aprobada pero sin informe.")
        print(f"  {label}: lista ({work_order_id})")


def build_clients() -> tuple["TestClient", "TestClient"]:
    """Dos clientes (gerente y técnico) sobre la API en proceso, con su BD y almacenamiento."""
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")  # aviso de Starlette sobre la librería del cliente
        from fastapi.testclient import TestClient

    from aeris.main import create_app

    app = create_app()
    # create_app configura los logs; aquí solo interesan avisos y errores.
    logging.getLogger().setLevel(logging.WARNING)
    first, second = (
        TestClient(app, base_url=BASE_URL, raise_server_exceptions=False) for _ in range(2)
    )
    return first, second


# ------------------------------------------------------------ ejecución


def report_existing(state: DemoState, variant: DemoVariant) -> int:
    print_state(state, variant)
    if state.complete:
        print(f"La demo {variant.tax_id} ya existe. No se ha creado ni cambiado nada.")
        return 0
    message = f"Demo incompleta: la empresa {variant.tax_id} existe, pero sus OT no son las "
    message += "esperadas (1 finalizada, 2 pendientes de aprobación y 2 asignadas)."
    if sum(state.statuses.values()) == sum(EXPECTED_STATUSES.values()):
        message += " Están las 5 OT en otros estados: puede que la demo ya se haya usado."
    print(f"{message} No se ha creado ni cambiado nada.", file=sys.stderr)
    return 1


def _warn_partial(owner: Engine, variant: DemoVariant) -> None:
    print(
        f"ATENCIÓN: la demo {variant.tax_id} ha quedado incompleta. No se ha limpiado nada y "
        "repetir el script no la completa. Detente y revisa antes de hacer nada más.",
        file=sys.stderr,
    )
    try:
        if (state := read_state(owner, variant)) is not None:
            print_state(state, variant)
    except Exception as exc:
        print(f"No se pudo leer el recuento ({type(exc).__name__}).", file=sys.stderr)


def seed(
    settings: Settings, passwords: Mapping[str, str], owner: Engine, variant: DemoVariant
) -> int:
    # Todo lo que puede fallar por el entorno se comprueba antes de la primera escritura en la BD.
    check_start_time(datetime.now(UTC))
    photos = prepare_photos(PHOTOS_DIR)
    print("Fotos elegidas: " + ", ".join(photo.name for photo in photos))
    signature = signature_base64()
    answers = checklist_answers(current_template("preventive"))
    check_report_engine(photos, base64.b64decode(signature), variant.tax_id)
    check_storage(settings)
    manager_client, technician_client = build_clients()

    with manager_client, technician_client:
        health = manager_client.get(f"{API_PREFIX}/health")
        if health.status_code != 200:
            raise DemoError(f"La API en proceso no está lista (HTTP {health.status_code}).")
        names = (settings.csrf_cookie_name, settings.csrf_header_name)
        manager = ApiUser(manager_client, *names)
        technician = ApiUser(technician_client, *names)
        today = datetime.now(MADRID).date()

        create_tenant_and_users(owner, variant, passwords)
        # Desde aquí hay datos confirmados: cualquier fallo deja la demo a medias.
        try:
            print("Empresa y usuarios creados. Creando los datos por la API:")
            manager.login(variant.manager_email, passwords[PASSWORD_VARS[0]])
            technician_id = technician.login(variant.technician_email, passwords[PASSWORD_VARS[1]])
            installation_id, equipment = create_site(manager)
            create_work_orders(
                manager,
                technician,
                technician_id,
                installation_id,
                equipment,
                answers,
                photos,
                signature,
                today,
            )
            state = read_state(owner, variant)
            if state is None or not state.complete:
                raise DemoError("El recuento final no es el esperado.")
        except BaseException:  # también Ctrl+C
            _warn_partial(owner, variant)
            raise

        # Con la demo ya completa, un fallo al cerrar sesión no la deja a medias: solo se avisa.
        for user in (technician, manager):
            try:
                user.logout()
            except Exception as exc:
                print(f"Aviso: no se pudo cerrar una sesión ({type(exc).__name__}).")

    print_state(state, variant)
    print(f"Demo {variant.tax_id} creada. Fecha de las OT: {today:%d/%m/%Y}.")
    print(
        f"Usuarios: {variant.manager_email} y {variant.technician_email} "
        "(contraseñas: las de tu entorno)."
    )
    return 0


def run(env: Mapping[str, str]) -> int:
    variant = parse_variant(env)  # lo primero: un valor no válido no llega a abrir conexiones
    print(f"Variante {variant.number}: {variant.tax_id}.")
    settings = load_settings()
    passwords = check_environment(settings, env)
    connect_args = {"connect_timeout": settings.db_connect_timeout_s}
    owner = create_engine(
        settings.migrations_database_url, hide_parameters=True, connect_args=connect_args
    )
    app = create_engine(settings.database_url, hide_parameters=True, connect_args=connect_args)
    try:
        check_database(owner, app)
        existing = read_state(owner, variant)
        if existing is not None:
            # Antes de cualquier escritura, también la del objeto temporal del almacenamiento.
            return report_existing(existing, variant)
        return seed(settings, passwords, owner, variant)
    finally:
        app.dispose()
        owner.dispose()


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Datos de demo de V0 en una empresa ficticia nueva (solo local)."
    )
    parser.parse_args(sys.argv[1:] if argv is None else argv)
    # Las plantillas de checklist y los recursos del informe son rutas relativas a apps/api.
    os.chdir(API_DIR)
    try:
        return run(os.environ)
    except DemoError as exc:
        print(f"Error: {exc}", file=sys.stderr)
    except KeyboardInterrupt:
        print("Interrumpido.", file=sys.stderr)
        return 130
    except Exception as exc:
        # Sin traza ni texto: un error de BD puede llevar valores de las filas.
        print(f"Error inesperado ({type(exc).__name__}).", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
