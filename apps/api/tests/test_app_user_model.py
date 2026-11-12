"""select(AppUser) no debe pedir columnas sin SELECT para aeris_app (migración 0006)."""

import re

from sqlalchemy import select
from sqlalchemy.dialects import postgresql

from aeris.models import AppUser

DENIED = ("password_hash", "failed_login_count", "locked_until")
GRANTED = (
    "id",
    "tenant_id",
    "name",
    "email",
    "active",
    "roles",
    "language",
    "pressure_unit",
    "created_at",
    "updated_at",
)


def test_select_app_user_excludes_denied_columns() -> None:
    sql = str(select(AppUser).compile(dialect=postgresql.dialect()))
    for col in DENIED:
        assert col not in sql
    for col in GRANTED:
        assert re.search(rf"app_user\.{col}\b", sql), col
