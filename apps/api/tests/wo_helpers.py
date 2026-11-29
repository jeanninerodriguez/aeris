"""Utilidades de los tests HTTP de work_orders (solo funciones y un dataclass)."""

import hashlib
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, insert, select, text
from sqlalchemy.orm import Session, sessionmaker

from aeris.auth.deps import CurrentUser
from aeris.models import WoPhoto, WorkOrder
from aeris.signatures.schemas import SignatureCreate, SignatureOut
from aeris.signatures.service import create_signature
from tests.conftest import TENANT_A
from tests.crud_helpers import insert_customer, insert_equipment, insert_installation, post
from tests.signature_helpers import make_png, to_b64
from tests.test_auth_http import csrf, login, make_user

PATH = "/api/v1/work-orders"
TECH = "{technician}"
MANAGER = "{manager}"
ADMIN = "{admin}"
MANAGER_TECH = "{manager,technician}"
STATUSES = ("pending", "assigned", "in_progress", "pending_approval", "completed", "cancelled")


@dataclass(frozen=True)
class Site:
    """Cliente, instalación y equipos ficticios de una empresa, más un gerente creador."""

    tenant: str
    customer: str
    installation: str
    equipment: list[str]
    manager: str


def make_site(admin: Engine, tenant: str = TENANT_A, equipment_count: int = 2) -> Site:
    customer = insert_customer(admin, tenant)
    installation = insert_installation(admin, tenant, customer)
    equipment = [
        insert_equipment(admin, tenant, installation, f"Marca{n}", f"Modelo{n}")
        for n in range(equipment_count)
    ]
    return Site(
        tenant, customer, installation, equipment, make_user(admin, tenant, roles=MANAGER)["id"]
    )


def insert_work_order(
    admin: Engine,
    site: Site,
    *,
    status: str = "pending",
    technician: str | None = None,
    equipment: list[str] | None = None,
    created_at: datetime | None = None,
    wo_id: str | None = None,
    **extra: Any,
) -> str:
    """Inserta una OT directamente (como propietario) en el estado indicado."""
    wo_id = wo_id or str(uuid.uuid4())
    values = {
        "i": wo_id,
        "t": site.tenant,
        "n": site.installation,
        "s": status,
        "tech": technician,
        "u": site.manager,
        "c": created_at or datetime.now(UTC),
        "type": extra.pop("type", "preventive"),
        "reason": extra.pop("reason", None),
        "description": extra.pop("description", None),
    }
    assert not extra, extra
    with admin.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO work_order (id, tenant_id, installation_id, type, status, "
                "assigned_technician_id, involves_refrigerant, has_checklist, reason, description, "
                "created_by, created_at) VALUES (:i, :t, :n, :type, :s, :tech, false, true, "
                ":reason, :description, :u, :c)"
            ),
            values,
        )
        for position, equipment_id in enumerate(equipment or site.equipment, start=1):
            conn.execute(
                text(
                    "INSERT INTO wo_equipment (tenant_id, work_order_id, equipment_id, "
                    "installation_id, position) VALUES (:t, :w, :e, :n, :p)"
                ),
                {
                    "t": site.tenant,
                    "w": wo_id,
                    "e": equipment_id,
                    "n": site.installation,
                    "p": position,
                },
            )
    return wo_id


def as_user(api: TestClient, user: dict[str, str]) -> None:
    """Cambia la sesión del cliente al usuario indicado."""
    assert login(api, user["email"]).status_code == 200


def new_user(
    admin: Engine, roles: str, tenant: str = TENANT_A, *, active: bool = True
) -> dict[str, str]:
    return make_user(admin, tenant, roles=roles, active=active)


def create_body(site: Site, **changes: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "installation_id": site.installation,
        "type": "preventive",
        "equipment_ids": list(site.equipment),
        "involves_refrigerant": False,
        "has_checklist": True,
    }
    return {**body, **changes}


def transition(api: TestClient, wo_id: str, action: str, body: dict[str, Any] | None = None) -> Any:
    url = f"{PATH}/{wo_id}/transitions/{action}"
    if body is None:
        return api.post(url, headers=csrf(api))
    return post(api, url, body)


def action_body(action: str, technician: str | None = None) -> dict[str, Any] | None:
    """Cuerpo mínimo válido de cada acción."""
    if action == "assign":
        return {"technician_id": technician, "scheduled_date": "2026-12-01"}
    if action == "request-fix":
        return {"reason": "Faltan fotos del equipo.", "unlocked_blocks": ["photos"]}
    return None


def work_order_row(admin: Engine, wo_id: str) -> Any:
    with admin.connect() as conn:
        return (
            conn.execute(text("SELECT * FROM work_order WHERE id = :i"), {"i": wo_id})
            .mappings()
            .one()
        )


def audit_rows(admin: Engine, entity_id: str) -> list[Any]:
    with admin.connect() as conn:
        return list(
            conn.execute(
                text(
                    "SELECT tenant_id, user_id, entity, action_type, delta_payload FROM audit_log "
                    "WHERE entity = 'work_order' AND entity_id = :i ORDER BY timestamp_utc, id"
                ),
                {"i": entity_id},
            ).mappings()
        )


def insert_photos(
    session: Session, wo_id: str, user_id: uuid.UUID, count: int, tenant: str = TENANT_A
) -> list[str]:
    """Inserta `count` filas de wo_photo (sin objeto en el almacenamiento) con la sesión dada.

    Para los tests que solo necesitan que la OT «tenga fotos» (firma, submit, approve). La sesión
    ya debe llevar el contexto de tenant. Devuelve los hashes insertados. Sin commit.
    """
    hashes = []
    for _ in range(count):
        photo_id = uuid.uuid4()
        digest = hashlib.sha256(photo_id.bytes).hexdigest()
        session.execute(
            insert(WoPhoto).values(
                id=photo_id,
                tenant_id=uuid.UUID(tenant),
                work_order_id=uuid.UUID(wo_id),
                storage_key=f"{tenant}/work-orders/{wo_id}/photos/{photo_id}.jpg",
                sha256=digest,
                size_bytes=1000,
                width=1600,
                height=1200,
                content_type="image/jpeg",
                captured_at=datetime.now(UTC),
                captured_at_source="device",
                uploaded_by=user_id,
            )
        )
        hashes.append(digest)
    return hashes


def add_photos(
    source: sessionmaker[Session] | Engine, wo_id: str, count: int = 3, *, tenant: str = TENANT_A
) -> None:
    """Deja la OT con al menos `count` fotos (rellena las que falten), con commit propio.

    `source` es la fábrica de sesiones de la app o un motor (sesión con el contexto de tenant).
    """
    with Session(source) if isinstance(source, Engine) else source() as session:
        session.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": tenant})
        work_order = session.scalars(
            select(WorkOrder).where(WorkOrder.id == uuid.UUID(wo_id))
        ).one()
        assert work_order.assigned_technician_id is not None
        existing = session.scalar(
            select(func.count()).select_from(WoPhoto).where(WoPhoto.work_order_id == work_order.id)
        )
        assert existing is not None
        insert_photos(
            session, wo_id, work_order.assigned_technician_id, max(0, count - existing), tenant
        )
        session.commit()


def sign_work_order(
    factory: sessionmaker[Session],
    wo_id: str,
    *,
    tenant: str = TENANT_A,
    signer_name: str = "Cliente Ficticio",
    signer_role: str = "Titular",
    photos: int = 3,
) -> SignatureOut:
    """Firma la OT como su técnico asignado con `create_signature` (mismos CHECK que la API).

    Sesión de la app con el contexto de tenant (como `get_tenant_session`) y commit propio.
    La OT debe estar en ejecución y con el checklist completo, como en la API. Firmar exige al
    menos 3 fotos: `photos` es el mínimo que se deja puesto antes de firmar (0 = no añade ninguna).
    """
    if photos:
        add_photos(factory, wo_id, photos, tenant=tenant)
    with factory() as session:
        session.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": tenant})
        work_order = session.scalars(
            select(WorkOrder).where(WorkOrder.id == uuid.UUID(wo_id)).with_for_update()
        ).one()
        assert work_order.assigned_technician_id is not None
        user = CurrentUser(
            user_id=work_order.assigned_technician_id,
            tenant_id=uuid.UUID(tenant),
            roles=("technician",),
            name="Nombre Ficticio",
            language="es",
            token_hash="x",
        )
        body = SignatureCreate(
            signer_name=signer_name, signer_role=signer_role, signature_png=to_b64(make_png())
        )
        out = create_signature(session, user, work_order, body)
        session.commit()
        return out


def sign_pending_approval(admin: Engine, factory: sessionmaker[Session], wo_id: str) -> None:
    """Firma una OT insertada en `pending_approval` (approve exige la firma, como submit).

    La firma solo se puede crear con la OT en ejecución: pasa un instante a `in_progress`, firma
    y vuelve a `pending_approval`. Para OT sin plantilla de checklist (equipos «ducted», como los
    de `make_site`); con plantilla habría que rellenar también el checklist.
    """
    with admin.begin() as conn:
        conn.execute(
            text("UPDATE work_order SET status = 'in_progress' WHERE id = :i"), {"i": wo_id}
        )
    sign_work_order(factory, wo_id)
    with admin.begin() as conn:
        conn.execute(
            text("UPDATE work_order SET status = 'pending_approval' WHERE id = :i"), {"i": wo_id}
        )
