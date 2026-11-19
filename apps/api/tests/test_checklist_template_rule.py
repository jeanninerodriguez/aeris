"""Regla de plantilla del checklist: split_preventivo v1 solo para OT preventivas con checklist y
solo equipos split de pared. Función `template_for_work_order` y su efecto vía HTTP."""

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select, text
from sqlalchemy.orm import Session, sessionmaker

from aeris.checklists.templates import (
    SUPPORTED_TYPOLOGIES,
    TemplateNotFoundError,
    template_for_work_order,
)
from aeris.models import WorkOrder
from tests.checklist_helpers import (
    TECH,
    checklist_url,
    put,
    set_has_checklist,
    set_typology,
    split_site,
)
from tests.conftest import TENANT_A
from tests.test_auth_http import error_of
from tests.wo_helpers import as_user, insert_work_order, make_site, new_user


@pytest.fixture
def tenant_session(tfactory: sessionmaker[Session]) -> Iterator[Session]:
    session = tfactory()
    session.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TENANT_A})
    yield session
    session.rollback()
    session.close()


def _order(session: Session, wo_id: str) -> WorkOrder:
    return session.scalars(select(WorkOrder).where(WorkOrder.id == wo_id)).one()


def test_supported_typologies_constant() -> None:
    assert frozenset({"wall_split", "cassette"}) == SUPPORTED_TYPOLOGIES


def test_two_wall_splits_get_the_template(tadmin: Engine, tenant_session: Session) -> None:
    wo = insert_work_order(tadmin, split_site(tadmin, equipment_count=2), status="in_progress")
    template = template_for_work_order(tenant_session, _order(tenant_session, wo))
    assert (template.code, template.version) == ("split_preventivo", 1)


def _case_without_checklist(admin: Engine) -> str:
    wo = insert_work_order(admin, split_site(admin))
    set_has_checklist(admin, wo, False)
    return wo


def _case_corrective(admin: Engine) -> str:
    return insert_work_order(admin, split_site(admin), type="corrective")


def _case_ducted(admin: Engine) -> str:
    site = split_site(admin)
    set_typology(admin, site.equipment, "ducted")
    return insert_work_order(admin, site)


def _case_mixed(admin: Engine) -> str:
    site = split_site(admin, equipment_count=2)
    set_typology(admin, site.equipment[1:], "ducted")
    return insert_work_order(admin, site)


def _case_no_equipment(admin: Engine) -> str:
    return insert_work_order(admin, make_site(admin), equipment=[])


CASES = [
    _case_without_checklist,
    _case_corrective,
    _case_ducted,
    _case_mixed,
    _case_no_equipment,
]


@pytest.mark.parametrize("case", CASES, ids=lambda f: f.__name__)
def test_rule_rejects(case, tadmin: Engine, tenant_session: Session) -> None:  # type: ignore[no-untyped-def]
    wo = case(tadmin)
    with pytest.raises(TemplateNotFoundError):
        template_for_work_order(tenant_session, _order(tenant_session, wo))


@pytest.mark.parametrize("case", CASES, ids=lambda f: f.__name__)
def test_rule_rejects_over_http(case, api: TestClient, tadmin: Engine) -> None:  # type: ignore[no-untyped-def]
    wo = case(tadmin)
    manager = new_user(tadmin, "{admin}")
    as_user(api, manager)
    response = api.get(checklist_url(wo))
    assert (response.status_code, error_of(response)["code"]) == (404, "checklist_not_found")
    # El técnico asignado: misma respuesta en lectura y en escritura.
    technician = new_user(tadmin, TECH)
    with tadmin.begin() as conn:
        conn.execute(
            text(
                "UPDATE work_order SET assigned_technician_id = :u, status = 'in_progress' "
                "WHERE id = :i"
            ),
            {"u": technician["id"], "i": wo},
        )
    as_user(api, technician)
    for response in (api.get(checklist_url(wo)), put(api, wo, {})):
        assert (response.status_code, error_of(response)["code"]) == (404, "checklist_not_found")
