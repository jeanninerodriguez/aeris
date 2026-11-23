"""POST y GET /work-orders/{id}/signature por HTTP (S7 paso 2a, parte B).

Rojo previo (motivo de cada grupo; sin el router/servicio todo daría 404 de ruta):
- Contrato y persistencia: el POST debe sellar la instantánea en el servidor y devolver solo
  cuatro claves; sin esto no hay firma verificable.
- Permisos y CSRF: solo el técnico asignado firma; el resto lo decide el servidor, no la interfaz.
- Estado y duplicados: una firma por OT, y `already_signed` se explica antes que el estado.
- Checklist e imagen: no se firma con el checklist a medias ni con una imagen que no es un PNG.
- Validación de forma: el cuerpo se sanea (recorte, longitudes, campos de más) antes de tocar BD.
- Orden de comprobaciones: cada error debe salir en el lugar acordado.
- Auditoría y logs: solo fecha y hash; nunca nombre, cargo, imagen ni instantánea.
- Concurrencia: FOR UPDATE; dos firmas simultáneas, una gana y la otra recibe 409.
- GET y aislamiento: resumen sin datos pesados y nada de otras empresas.
"""

import json
import logging
import re
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.orm import Session, sessionmaker

from aeris.signatures.snapshot import MAX_PNG_BYTES
from aeris.signatures.verify import verify_stored_signature
from tests.checklist_helpers import (
    ITEMS,
    MEASUREMENTS,
    TECH,
    answer,
    make_checklist_wo,
    put,
    set_has_checklist,
    split_site,
)
from tests.conftest import TENANT_A, TENANT_B
from tests.signature_helpers import make_png, to_b64
from tests.test_auth_http import csrf, make_client
from tests.wo_helpers import (
    MANAGER,
    MANAGER_TECH,
    PATH,
    action_body,
    add_photos,
    as_user,
    audit_rows,
    insert_work_order,
    new_user,
    sign_work_order,
    transition,
)

VALUES = {"supply_air_temp_c": 12, "return_air_temp_c": 24, "air_speed_ms": 2.5}
NAME = "Nombre Distintivo Zeta"
ROLE = "Cargo Distintivo Zeta"
KEYS = {"signed_at", "signer_name", "signer_role", "snapshot_sha256"}


def sig_url(wo: str) -> str:
    return f"{PATH}/{wo}/signature"


def body(**changes: Any) -> dict[str, Any]:
    base = {"signer_name": NAME, "signer_role": ROLE, "signature_png": to_b64(make_png())}
    return {**base, **changes}


def sign(api: TestClient, wo: str, payload: dict[str, Any] | None = None) -> Any:
    return api.post(sig_url(wo), json=body() if payload is None else payload, headers=csrf(api))


def code_of(response: Any) -> str:
    return str(response.json()["error"]["code"])


def fill(api: TestClient, wo: str) -> None:
    payload = {"answers": [answer(c) for c in ITEMS], **VALUES}
    assert put(api, wo, payload).status_code == 200


def ready(
    admin: Engine,
    api: TestClient,
    status: str = "in_progress",
    *,
    complete: bool = True,
    photos: int = 3,
) -> tuple[str, dict[str, str]]:
    """OT con plantilla asignada a un técnico que ya tiene sesión; checklist completo si procede.

    Desde S6 firmar exige 3 fotos: `photos` las deja puestas (0 = ninguna).
    """
    wo, tech = make_checklist_wo(admin, status)
    as_user(api, tech)
    if complete and status == "in_progress":
        fill(api, wo)
    if photos:
        add_photos(admin, wo, photos)
    return wo, tech


def no_template_wo(
    admin: Engine, status: str = "in_progress", *, photos: int = 3
) -> tuple[str, dict[str, str]]:
    tech = new_user(admin, TECH)
    wo = insert_work_order(
        admin, split_site(admin), status=status, technician=tech["id"], type="corrective"
    )
    if photos:
        add_photos(admin, wo, photos)
    return wo, tech


def signature_row(admin: Engine, wo: str) -> Any:
    with admin.connect() as conn:
        return (
            conn.execute(text("SELECT * FROM wo_signature WHERE work_order_id = :w"), {"w": wo})
            .mappings()
            .one_or_none()
        )


def signature_audits(admin: Engine, wo: str) -> list[Any]:
    return [r for r in audit_rows(admin, wo) if r["action_type"] == "signature.create"]


# ---- POST: contrato y persistencia


def test_post_returns_201_with_exactly_four_keys(api: TestClient, tadmin: Engine) -> None:
    wo, _ = ready(tadmin, api)
    response = sign(api, wo)
    assert response.status_code == 201, response.text
    data = response.json()
    assert set(data) == KEYS
    assert data["signer_name"] == NAME and data["signer_role"] == ROLE
    assert len(data["snapshot_sha256"]) == 64


def test_stored_row_verifies_and_signed_at_matches_the_snapshot(
    api: TestClient, tadmin: Engine
) -> None:

    wo, tech = ready(tadmin, api)
    png = make_png()
    response = sign(api, wo, body(signature_png=to_b64(png)))
    row = signature_row(tadmin, wo)
    assert row is not None
    verify_stored_signature(
        row["snapshot"], row["snapshot_sha256"], bytes(row["signature_png"]), row["png_sha256"]
    )
    assert bytes(row["signature_png"]) == png
    snapshot = json.loads(row["snapshot"])
    assert snapshot["signed_at"] == row["signed_at"].strftime("%Y-%m-%dT%H:%M:%S.%fZ")
    assert datetime.fromisoformat(response.json()["signed_at"]) == row["signed_at"]
    assert response.json()["snapshot_sha256"] == row["snapshot_sha256"]
    assert str(row["signed_by_user_id"]) == tech["id"]
    assert snapshot["technician"] == {"user_id": tech["id"]}
    assert snapshot["template"] == {"code": "split_preventivo", "version": 1}
    assert [a["item_code"] for a in snapshot["answers"]] == sorted(ITEMS)
    assert snapshot["measurements"] == {
        "air_speed_ms": "2.50",
        "return_air_temp_c": "24.00",
        "supply_air_temp_c": "12.00",
    }
    assert snapshot["work_order"]["equipment_ids"]  # en el orden de `position`


def test_order_without_template_signs_with_null_template(api: TestClient, tadmin: Engine) -> None:

    wo, tech = no_template_wo(tadmin)
    as_user(api, tech)
    response = sign(api, wo)
    assert response.status_code == 201, response.text
    snapshot = json.loads(signature_row(tadmin, wo)["snapshot"])
    assert snapshot["template"] is None
    assert snapshot["answers"] == [] and snapshot["measurements"] == {}


def test_name_and_role_are_trimmed(api: TestClient, tadmin: Engine) -> None:
    wo, _ = ready(tadmin, api)
    response = sign(api, wo, body(signer_name=f"  \t{NAME}\n ", signer_role=f"  {ROLE}  "))
    assert response.status_code == 201, response.text
    assert response.json()["signer_name"] == NAME and response.json()["signer_role"] == ROLE
    row = signature_row(tadmin, wo)
    assert (row["signer_name"], row["signer_role"]) == (NAME, ROLE)


def test_name_of_exactly_120_characters_and_png_of_exactly_200_kib_are_accepted(
    api: TestClient, tadmin: Engine
) -> None:
    wo, _ = ready(tadmin, api)
    payload = body(signer_name="ñ" * 120, signature_png=to_b64(make_png(pad_to=MAX_PNG_BYTES)))
    assert sign(api, wo, payload).status_code == 201


# ---- POST: sesión, roles y CSRF


def test_post_without_session_is_401(api: TestClient, tadmin: Engine) -> None:
    wo, _ = ready(tadmin, api)
    api.cookies.clear()
    assert api.post(sig_url(wo), json=body()).status_code == 401


@pytest.mark.parametrize("roles", ["{manager}", "{admin}"])
def test_manager_and_admin_cannot_sign(api: TestClient, tadmin: Engine, roles: str) -> None:
    wo, _ = ready(tadmin, api)
    as_user(api, new_user(tadmin, roles))
    response = sign(api, wo)
    assert (response.status_code, code_of(response)) == (403, "forbidden")
    assert signature_row(tadmin, wo) is None


def test_other_pure_technician_does_not_see_the_order(api: TestClient, tadmin: Engine) -> None:
    # Igual que el PUT del checklist: la visibilidad del técnico va primero (404, no 403).
    wo, _ = ready(tadmin, api)
    as_user(api, new_user(tadmin, TECH))
    response = sign(api, wo)
    assert (response.status_code, code_of(response)) == (404, "work_order_not_found")
    assert signature_row(tadmin, wo) is None


def test_not_assigned_manager_technician_gets_403(api: TestClient, tadmin: Engine) -> None:
    wo, _ = ready(tadmin, api)
    as_user(api, new_user(tadmin, MANAGER_TECH))  # la ve como gerente, pero no es suya
    response = sign(api, wo)
    assert (response.status_code, code_of(response)) == (403, "forbidden")
    assert signature_row(tadmin, wo) is None
    assert signature_audits(tadmin, wo) == []


def test_post_requires_csrf(api: TestClient, tadmin: Engine) -> None:
    wo, _ = ready(tadmin, api)
    response = api.post(sig_url(wo), json=body())
    assert (response.status_code, code_of(response)) == (403, "csrf_failed")
    assert signature_row(tadmin, wo) is None


# ---- POST: estado y duplicados


@pytest.mark.parametrize("status", ["assigned", "pending_approval", "completed"])
def test_wrong_status_is_409_not_editable(api: TestClient, tadmin: Engine, status: str) -> None:
    wo, _ = ready(tadmin, api, status)
    response = sign(api, wo)
    assert (response.status_code, code_of(response)) == (409, "work_order_not_editable")
    assert signature_row(tadmin, wo) is None


def test_second_signature_is_409_already_signed(api: TestClient, tadmin: Engine) -> None:
    wo, _ = ready(tadmin, api)
    first = sign(api, wo)
    second = sign(api, wo, body(signer_name="Otra Persona"))
    assert (second.status_code, code_of(second)) == (409, "already_signed")
    row = signature_row(tadmin, wo)
    assert row["signer_name"] == NAME
    assert row["snapshot_sha256"] == first.json()["snapshot_sha256"]
    assert len(signature_audits(tadmin, wo)) == 1


def test_signed_and_pending_approval_says_already_signed_not_not_editable(
    api: TestClient, tadmin: Engine
) -> None:
    wo, _ = ready(tadmin, api)
    assert sign(api, wo).status_code == 201
    assert transition(api, wo, "submit").status_code == 200
    response = sign(api, wo)
    assert (response.status_code, code_of(response)) == (409, "already_signed")


def test_signature_is_kept_after_request_fix_and_still_409(api: TestClient, tadmin: Engine) -> None:
    wo, tech = ready(tadmin, api)
    signed = sign(api, wo).json()
    assert transition(api, wo, "submit").status_code == 200
    as_user(api, new_user(tadmin, MANAGER))
    assert transition(api, wo, "request-fix", action_body("request-fix")).status_code == 200
    as_user(api, tech)
    response = sign(api, wo)
    assert (response.status_code, code_of(response)) == (409, "already_signed")
    assert api.get(sig_url(wo)).json()["snapshot_sha256"] == signed["snapshot_sha256"]
    assert signature_row(tadmin, wo)["snapshot_sha256"] == signed["snapshot_sha256"]


def test_unique_violation_is_translated_to_409(
    api: TestClient,
    tadmin: Engine,
    tfactory: sessionmaker[Session],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Red de seguridad: si has_signature no ve la firma, el UNIQUE de la BD sigue dando 409."""
    from aeris.signatures import service

    wo, _ = ready(tadmin, api)
    sign_work_order(tfactory, wo)
    monkeypatch.setattr(service, "has_signature", lambda *_a, **_k: False)
    response = sign(api, wo)
    assert (response.status_code, code_of(response)) == (409, "already_signed")
    assert len(signature_audits(tadmin, wo)) == 0  # la firma del helper no audita; la 2.ª tampoco


# ---- POST: checklist e imagen


def test_incomplete_checklist_is_422_with_the_submit_shape(api: TestClient, tadmin: Engine) -> None:
    wo, _ = ready(tadmin, api, complete=False)
    assert put(api, wo, {"answers": [answer("filters")], "air_speed_ms": 1}).status_code == 200
    response = sign(api, wo)
    assert (response.status_code, code_of(response)) == (422, "checklist_incomplete")
    error = response.json()["error"]
    assert set(error) == {"code", "message", "request_id", "missing_items", "missing_measurements"}
    assert error["missing_items"] == [c for c in ITEMS if c != "filters"]
    assert error["missing_measurements"] == [m for m in MEASUREMENTS if m != "air_speed_ms"]
    assert signature_row(tadmin, wo) is None and signature_audits(tadmin, wo) == []


def test_nothing_saved_reports_everything(api: TestClient, tadmin: Engine) -> None:
    wo, _ = ready(tadmin, api, complete=False)
    error = sign(api, wo).json()["error"]
    assert error["missing_items"] == ITEMS
    assert error["missing_measurements"] == list(MEASUREMENTS)


@pytest.mark.parametrize(
    "png",
    [
        "%%%no-es-base64%%%",
        to_b64(b"esto no es un png"),
        to_b64(make_png(pad_to=MAX_PNG_BYTES + 1)),  # 204801 bytes: cabe en el campo, no en el PNG
        "",
    ],
    ids=["base64_invalid", "png_corrupt", "over_200_kib", "empty"],
)
def test_invalid_image_is_422(api: TestClient, tadmin: Engine, png: str) -> None:
    wo, _ = ready(tadmin, api)
    response = sign(api, wo, body(signature_png=png))
    assert (response.status_code, code_of(response)) == (422, "invalid_signature_image")
    assert signature_row(tadmin, wo) is None and signature_audits(tadmin, wo) == []


# ---- POST: validación de forma


@pytest.mark.parametrize(
    "changes",
    [
        {"signer_name": ""},
        {"signer_name": "   \t\n "},
        {"signer_name": "x" * 121},
        {"signer_role": ""},
        {"signer_role": "   "},
        {"signer_role": "x" * 121},
        {"signer_name": "Ana\x00"},
        {"extra_field": "x"},
        {"signature_png": "A" * 273069},
        {"signer_name": 5},
        {"signature_png": None},
    ],
    ids=[
        "name_empty", "name_blank", "name_121", "role_empty", "role_blank", "role_121",
        "name_nul", "extra_field", "png_over_field_limit", "name_not_str", "png_null",
    ],
)  # fmt: skip
def test_bad_shape_is_422_validation_error(
    api: TestClient, tadmin: Engine, changes: dict[str, Any]
) -> None:
    wo, _ = ready(tadmin, api)
    response = sign(api, wo, body(**changes))
    assert (response.status_code, code_of(response)) == (422, "validation_error")
    assert "A" * 50 not in response.text and "x" * 50 not in response.text
    assert signature_row(tadmin, wo) is None


def test_missing_fields_are_422(api: TestClient, tadmin: Engine) -> None:
    wo, _ = ready(tadmin, api)
    for missing in ("signer_name", "signer_role", "signature_png"):
        payload = body()
        del payload[missing]
        response = sign(api, wo, payload)
        assert (response.status_code, code_of(response)) == (422, "validation_error"), missing


def test_client_supplied_hashes_and_dates_are_rejected(api: TestClient, tadmin: Engine) -> None:
    wo, _ = ready(tadmin, api)
    for extra in ("snapshot_sha256", "png_sha256", "signed_at", "tenant_id", "snapshot"):
        response = sign(api, wo, body(**{extra: "x"}))
        assert (response.status_code, code_of(response)) == (422, "validation_error"), extra


# ---- POST: orden de comprobaciones


def test_order_unknown_order_beats_everything(api: TestClient, tadmin: Engine) -> None:
    ready(tadmin, api)
    response = sign(api, str(uuid.uuid4()), body(signature_png="%%%"))
    assert (response.status_code, code_of(response)) == (404, "work_order_not_found")


def test_order_not_assigned_beats_invalid_image(api: TestClient, tadmin: Engine) -> None:
    wo, _ = ready(tadmin, api)
    as_user(api, new_user(tadmin, MANAGER_TECH))
    response = sign(api, wo, body(signature_png="%%%"))
    assert (response.status_code, code_of(response)) == (403, "forbidden")


def test_order_already_signed_beats_incomplete_checklist(api: TestClient, tadmin: Engine) -> None:
    wo, _ = ready(tadmin, api)
    assert sign(api, wo).status_code == 201
    # Ahora el checklist cojea. Ya no se puede por la API (la OT firmada bloquea el PUT): va a BD.
    with tadmin.begin() as conn:
        conn.execute(
            text("UPDATE wo_checklist SET air_speed_ms = NULL WHERE work_order_id = :w"), {"w": wo}
        )
    response = sign(api, wo, body(signature_png="%%%"))
    assert (response.status_code, code_of(response)) == (409, "already_signed")


def test_order_status_beats_invalid_image_and_incomplete_checklist(
    api: TestClient, tadmin: Engine
) -> None:
    wo, _ = ready(tadmin, api, "assigned")
    response = sign(api, wo, body(signature_png="%%%"))
    assert (response.status_code, code_of(response)) == (409, "work_order_not_editable")


def test_order_invalid_image_beats_incomplete_checklist(api: TestClient, tadmin: Engine) -> None:
    wo, _ = ready(tadmin, api, complete=False)
    response = sign(api, wo, body(signature_png="%%%"))
    assert (response.status_code, code_of(response)) == (422, "invalid_signature_image")


def test_order_role_beats_shape(api: TestClient, tadmin: Engine) -> None:
    wo, _ = ready(tadmin, api)
    as_user(api, new_user(tadmin, MANAGER))
    assert sign(api, wo, body(signer_name="")).status_code == 403


# ---- Auditoría y logs


def test_audit_has_one_row_with_only_date_and_hash(api: TestClient, tadmin: Engine) -> None:
    wo, tech = ready(tadmin, api)
    png_b64 = to_b64(make_png())
    response = sign(api, wo, body(signature_png=png_b64))
    rows = signature_audits(tadmin, wo)
    assert len(rows) == 1
    row = rows[0]
    assert str(row["user_id"]) == tech["id"] and str(row["tenant_id"]) == TENANT_A
    assert row["entity"] == "work_order"
    payload = row["delta_payload"]
    assert set(payload) == {"signed_at", "snapshot_sha256"}
    stored = signature_row(tadmin, wo)
    assert datetime.fromisoformat(payload["signed_at"]) == stored["signed_at"]
    assert payload["snapshot_sha256"] == response.json()["snapshot_sha256"]
    dump = str(payload)
    assert NAME not in dump and ROLE not in dump and png_b64 not in dump
    assert "snapshot_version" not in dump and "answers" not in dump


def test_logs_carry_no_name_role_image_or_snapshot(
    api: TestClient, tadmin: Engine, caplog: pytest.LogCaptureFixture
) -> None:
    wo, _ = ready(tadmin, api, complete=False)
    png_b64 = to_b64(make_png())
    caplog.set_level(logging.DEBUG)
    sign(api, wo, body(signature_png=png_b64))  # 422: checklist incompleto
    fill(api, wo)
    assert sign(api, wo, body(signature_png=png_b64)).status_code == 201
    assert sign(api, wo, body(signature_png=png_b64)).status_code == 409
    assert sign(api, wo, body(signer_name="")).status_code == 422
    snapshot = signature_row(tadmin, wo)["snapshot"]
    haystack = caplog.text + " ".join(str(r.__dict__) for r in caplog.records)
    assert caplog.records  # el middleware de acceso sí registró las peticiones
    for secret in (NAME, ROLE, png_b64, snapshot, "snapshot"):
        assert secret not in haystack, secret


# ---- FOR UPDATE


def test_two_concurrent_posts_sign_only_once(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    """Dos clientes (TestClient, dos hilos): el segundo espera el FOR UPDATE y recibe 409."""
    wo, tech = ready(tadmin, api)
    clients = [make_client(tfactory), make_client(tfactory)]
    for client in clients:
        as_user(client, tech)
    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda c: sign(c, wo), clients))
    finally:
        for client in clients:
            client.close()
    assert sorted(r.status_code for r in results) == [201, 409]
    assert [code_of(r) for r in results if r.status_code == 409] == ["already_signed"]
    assert len(signature_audits(tadmin, wo)) == 1


def test_post_waits_for_the_row_lock_held_by_another_transaction(
    api: TestClient, tadmin: Engine
) -> None:
    """Determinista: con la fila de la OT bloqueada desde fuera, el POST espera (FOR UPDATE).

    El bloqueo externo es FOR NO KEY UPDATE y no FOR UPDATE a propósito: el INSERT en wo_signature
    toma FOR KEY SHARE sobre la OT por la clave foránea, que choca con FOR UPDATE pero no con
    FOR NO KEY UPDATE. Así solo el FOR UPDATE del endpoint puede hacer esperar al POST; con
    FOR UPDATE externo el test pasaría igualmente aunque se quitase el lock del endpoint.
    """
    import time

    wo, _ = ready(tadmin, api)
    headers = csrf(api)  # la cookie CSRF se lee antes de lanzar el hilo
    done = threading.Event()
    result: list[Any] = []

    def post() -> None:
        try:
            result.append(api.post(sig_url(wo), json=body(), headers=headers))
        finally:
            done.set()

    thread = threading.Thread(target=post, daemon=True)
    finished_early = False
    waited = 0.0
    blocker = tadmin.connect()
    transaction = blocker.begin()
    try:
        blocker.execute(
            text("SELECT id FROM work_order WHERE id = :w FOR NO KEY UPDATE"), {"w": wo}
        )
        thread.start()
        started = time.monotonic()
        finished_early = done.wait(timeout=1.5)
        waited = time.monotonic() - started
    finally:
        transaction.rollback()  # libera la fila pase lo que pase: el hilo nunca queda colgado
        blocker.close()
    thread.join(timeout=15)
    assert not finished_early, f"el POST terminó en {waited:.2f} s sin esperar el lock"
    assert done.is_set(), "el POST no terminó tras liberar el lock"
    assert result[0].status_code == 201, result[0].text


# ---- GET


def test_get_returns_the_summary_for_each_allowed_role(api: TestClient, tadmin: Engine) -> None:
    wo, tech = ready(tadmin, api)
    created = sign(api, wo).json()
    for user in (tech, new_user(tadmin, MANAGER), new_user(tadmin, "{admin}")):
        as_user(api, user)
        response = api.get(sig_url(wo))
        assert response.status_code == 200, response.text
        assert response.json() == created
        assert set(response.json()) == KEYS
        assert "png" not in response.text.lower() and 'snapshot"' not in response.text


def test_get_without_signature_is_404_signature_not_found(api: TestClient, tadmin: Engine) -> None:
    wo, _ = ready(tadmin, api)
    response = api.get(sig_url(wo))
    assert (response.status_code, code_of(response)) == (404, "signature_not_found")


def test_get_other_technician_gets_404_work_order(api: TestClient, tadmin: Engine) -> None:
    wo, _ = ready(tadmin, api)
    assert sign(api, wo).status_code == 201
    as_user(api, new_user(tadmin, TECH))
    response = api.get(sig_url(wo))
    assert (response.status_code, code_of(response)) == (404, "work_order_not_found")


def test_get_without_session_is_401(api: TestClient, tadmin: Engine) -> None:
    wo, _ = ready(tadmin, api)
    api.cookies.clear()
    assert api.get(sig_url(wo)).status_code == 401


def test_get_unknown_order_is_404(api: TestClient, tadmin: Engine) -> None:
    ready(tadmin, api)
    response = api.get(sig_url(str(uuid.uuid4())))
    assert (response.status_code, code_of(response)) == (404, "work_order_not_found")


def test_get_does_not_load_the_heavy_columns(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    from sqlalchemy import event

    wo, _ = ready(tadmin, api)
    assert sign(api, wo).status_code == 201
    statements: list[str] = []
    bind = tfactory.kw["bind"]

    @event.listens_for(bind, "before_cursor_execute")
    def _spy(_c: Any, _cur: Any, statement: str, *_a: Any) -> None:
        statements.append(statement.lower())

    try:
        assert api.get(sig_url(wo)).status_code == 200
    finally:
        event.remove(bind, "before_cursor_execute", _spy)
    reads = [s for s in statements if "from wo_signature" in s]
    assert reads
    heavy = re.compile(r"wo_signature\.snapshot\b(?!_)|wo_signature\.signature_png")
    assert not any(heavy.search(s) for s in reads), reads


# ---- Surrogates sueltos: 422 y no 500


LONE_SURROGATES = ["\ud800", "ab\udc00cd", "x\ud83dy\ude00z"]  # solo y suelto en medio de texto


@pytest.mark.parametrize("field", ["signer_name", "signer_role"])
@pytest.mark.parametrize("value", LONE_SURROGATES)
def test_lone_surrogate_in_signer_fields_is_422_without_echo(
    api: TestClient, tadmin: Engine, field: str, value: str
) -> None:
    wo, _ = ready(tadmin, api)
    # Escape \uXXXX en el JSON: un surrogate suelto no se puede codificar en UTF-8 por el cliente
    raw = json.dumps(body(**{field: value}), ensure_ascii=True)
    response = api.post(
        sig_url(wo), content=raw, headers={**csrf(api), "content-type": "application/json"}
    )
    assert response.status_code == 422, response.text
    assert code_of(response) == "validation_error"
    assert value not in response.text and "ud800" not in response.text.lower()
    assert signature_row(tadmin, wo) is None


# ---- Aislamiento entre empresas (CLAUDE.md)


def test_company_b_cannot_sign_or_read_company_a_signatures(
    api: TestClient, tadmin: Engine
) -> None:
    wo, _ = ready(tadmin, api)
    assert sign(api, wo).status_code == 201
    unsigned_wo, _ = ready(tadmin, api)
    for roles in (TECH, MANAGER, "{admin}", MANAGER_TECH):
        as_user(api, new_user(tadmin, roles, TENANT_B))
        got = api.get(sig_url(wo))
        assert (got.status_code, code_of(got)) == (404, "work_order_not_found"), roles
        if "technician" in roles:
            posted = sign(api, unsigned_wo)
            assert (posted.status_code, code_of(posted)) == (404, "work_order_not_found"), roles
    assert signature_row(tadmin, unsigned_wo) is None
    assert signature_audits(tadmin, unsigned_wo) == []


def test_signature_of_company_a_is_invisible_in_the_wo_table_for_b(
    api: TestClient, tadmin: Engine, tfactory: sessionmaker[Session]
) -> None:
    wo, _ = ready(tadmin, api)
    assert sign(api, wo).status_code == 201
    with tfactory() as session:
        session.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": TENANT_B})
        assert session.execute(text("SELECT count(*) FROM wo_signature")).scalar_one() == 0


def test_no_template_order_without_checklist_flag_signs(api: TestClient, tadmin: Engine) -> None:
    wo, tech = make_checklist_wo(tadmin)
    set_has_checklist(tadmin, wo, False)
    add_photos(tadmin, wo, 3)
    as_user(api, tech)
    assert sign(api, wo).status_code == 201
