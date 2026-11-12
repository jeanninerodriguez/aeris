"""Alta de filas en `audit_log`, siempre en la transacción de quien la llama.

No hace commit: si la auditoría falla, la transacción entera (con el cambio que audita) se
deshace. El payload lleva ids y valores de negocio, nunca datos personales innecesarios.
"""

import uuid
from typing import Any

from sqlalchemy import insert
from sqlalchemy.orm import Session

from aeris.models import AuditLog


def record_audit(
    session: Session,
    *,
    tenant_id: uuid.UUID,
    user_id: uuid.UUID,
    entity: str,
    entity_id: uuid.UUID,
    action_type: str,
    delta: dict[str, Any],
) -> None:
    session.execute(
        insert(AuditLog).values(
            tenant_id=tenant_id,
            user_id=user_id,
            entity=entity,
            entity_id=entity_id,
            action_type=action_type,
            delta_payload=delta,
        )
    )
