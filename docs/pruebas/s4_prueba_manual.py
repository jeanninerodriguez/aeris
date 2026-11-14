"""Prueba manual de S4 («Mis OT» del técnico). Solo para la BD de desarrollo local.

Qué hace: entra por la API como gerente y crea 4 OT de ejemplo (crear + asignar):
  - «Hoy»:      asignada a tecnico@demo-a.test, fecha de hoy.
  - «Atrasada»: asignada a tecnico@demo-a.test, fecha de ayer (assign no exige fecha futura).
  - «Mañana»:   asignada a tecnico@demo-a.test, fecha de mañana.
  - «Ajena»:    asignada a gerente.tecnico@demo-a.test (otro técnico), fecha de hoy.
Después comprueba por la API los permisos y los campos del detalle y del listado.

Límites: solo usa la API (sin SQL), no borra nada, no usa dependencias nuevas, no imprime
contraseñas, cookies, tokens ni el valor CSRF. Se niega a correr si AERIS_ENV no es «local» o si
la URL de la API no es localhost / 127.0.0.1. Cada ejecución crea 4 OT nuevas (no reutiliza ni
borra las anteriores); se reconocen por el motivo «[S4-PRUEBA] …».

NOTA: «Sin fecha» no se puede crear por la API en V0 porque assign exige scheduled_date; ese grupo
solo queda cubierto por el test unitario (apps/web/test/ui/my-work-orders.test.ts).

Cómo se lanza (con Docker ya arrancado: PostgreSQL sano; ver CLAUDE.md §6)
  Terminal 1 (API):
      cd ~/aeris/apps/api && uv run uvicorn aeris.main:app --reload
  Terminal 2 (web):
      cd ~/aeris && pnpm --filter @aeris/web dev
  Terminal 3 (este script):
      cd ~/aeris/apps/api && AERIS_ENV=local uv run python ../../docs/pruebas/s4_prueba_manual.py
  Lee SEED_PASSWORD_MANAGER y SEED_PASSWORD_TECHNICIAN del entorno o, si faltan, de ~/aeris/.env.
  Usa los datos del seed (seed_dev.py). Si faltan los usuarios o la instalación demo-a, lanza antes:
      cd ~/aeris/apps/api && AERIS_ENV=local uv run python scripts/seed_dev.py
  Opcional: API_URL (por defecto http://127.0.0.1:<API_PORT o 8000>).

Qué comprobar a mano a 360 px (DevTools → modo móvil) en http://localhost:3000
  Entra como tecnico@demo-a.test (Mis OT está en /technician):
  a) Grupos y orden: Hoy → Atrasadas → Próximas (Sin fecha: ver nota; no se puede crear aquí).
  b) La OT de ayer lleva la marca «Atrasada» (texto visible, no solo color).
  c) Detalle (/technician/work-orders/<id>) sin datos prohibidos: sin NIF, contactos, notas de
     acceso ni número de serie (el script ya lo comprueba en la respuesta de la API).
  d) «Iniciar intervención» → la OT pasa a «En ejecución».
  e) OT ajena: abre /technician/work-orders/<id de «Ajena»> con la sesión de tecnico → 404.
  Cierra sesión y entra como gerente.tecnico@demo-a.test:
  f) «Mis OT» muestra solo las suyas (la «Ajena»), no las de tecnico.
  g) En el detalle de una OT de tecnico (por URL) no aparece «Iniciar intervención».
"""

import http.client
import json
import os
import sys
import uuid
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

ROOT_ENV = Path(__file__).resolve().parents[2] / ".env"
API_PREFIX = "/api/v1"
TENANT_SUFFIX = "a1"  # empresa demo-a del seed
DOMAIN = "demo-a.test"
MARK = "[S4-PRUEBA]"

# Claves exactas permitidas, tomadas de apps/api/tests/test_work_orders_http.py (LIST_KEYS, etc.).
LIST_KEYS = {
    "id", "installation_id", "type", "status", "assigned_technician_id", "scheduled_date",
    "involves_refrigerant", "has_checklist", "criticality", "reason", "description", "created_by",
    "assigned_at", "started_at", "submitted_at", "closed_at", "unlocked_blocks", "created_at",
    "updated_at",
}  # fmt: skip
DETAIL_KEYS = LIST_KEYS | {"customer_name", "installation", "equipment"}
ITEM_KEYS = LIST_KEYS | {"customer_name", "installation_name", "installation_city", "equipment"}
INSTALLATION_KEYS = {"id", "name", "address_line", "postal_code", "city"}
EQUIPMENT_KEYS = {"id", "typology", "brand", "model", "location"}
# Cadenas que no deben aparecer nunca en la respuesta del técnico (mismas que los tests de la API).
FORBIDDEN = ("tax_id", "contact_", "access_notes", "serial_number", "password")


def demo_id(kind: int) -> str:
    """Ids fijos del seed (seed_dev.demo_id): 2 instalación, 3 y 4 equipos."""
    return str(uuid.UUID(f"00000000-0000-4000-8000-{kind:010d}{TENANT_SUFFIX}"))


def read_dotenv(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if path.is_file():
        for raw in path.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if line and not line.startswith("#") and "=" in line:
                key, _, value = line.partition("=")
                values[key.strip()] = value.strip().strip("'\"")
    return values


class Client:
    """Cliente HTTP mínimo con cookies a mano (son Secure y la API local va en http)."""

    def __init__(self, base: str) -> None:
        parts = urlsplit(base)
        self.host = parts.hostname or ""
        self.port = parts.port or 80
        self.cookies: dict[str, str] = {}

    def call(self, method: str, path: str, body: Any = None) -> tuple[int, Any]:
        headers = {"Accept": "application/json"}
        payload = None
        if body is not None:
            payload = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        if self.cookies:
            headers["Cookie"] = "; ".join(f"{k}={v}" for k, v in self.cookies.items())
        if method != "GET" and "aeris_csrf" in self.cookies:
            headers["X-CSRF-Token"] = self.cookies["aeris_csrf"]
        conn = http.client.HTTPConnection(self.host, self.port, timeout=15)
        try:
            conn.request(method, API_PREFIX + path, body=payload, headers=headers)
            response = conn.getresponse()
            raw = response.read().decode()
            for cookie in response.msg.get_all("Set-Cookie") or []:
                name, _, rest = cookie.partition("=")
                self.cookies[name] = rest.split(";", 1)[0]
        finally:
            conn.close()
        try:
            return response.status, json.loads(raw) if raw else None
        except json.JSONDecodeError:
            return response.status, raw

    def login(self, email: str, password: str) -> dict[str, Any]:
        status, data = self.call("POST", "/auth/login", {"email": email, "password": password})
        if status != 200:
            sys.exit(f"No se pudo iniciar sesión como {email} (HTTP {status}). ¿Existe el seed?")
        return data  # type: ignore[no-any-return]


results: list[bool] = []


def check(ok: bool, text: str) -> None:
    results.append(ok)
    print(f"  [{'OK' if ok else 'FALLO'}] {text}")


def main() -> None:
    dotenv = read_dotenv(ROOT_ENV)
    env = {**dotenv, **os.environ}
    if env.get("AERIS_ENV") != "local":
        sys.exit("Este script solo se ejecuta con AERIS_ENV=local.")
    base = env.get("API_URL") or f"http://127.0.0.1:{env.get('API_PORT', '8000')}"
    if urlsplit(base).hostname not in ("localhost", "127.0.0.1"):
        sys.exit("API_URL debe apuntar a localhost o 127.0.0.1.")
    pw_manager = env.get("SEED_PASSWORD_MANAGER", "")
    pw_tech = env.get("SEED_PASSWORD_TECHNICIAN", "")
    if not pw_manager or not pw_tech:
        sys.exit("Faltan SEED_PASSWORD_MANAGER y/o SEED_PASSWORD_TECHNICIAN (entorno o .env).")

    print("Iniciando sesión (gerente, tecnico y gerente.tecnico)…")
    manager, tech, both = Client(base), Client(base), Client(base)
    manager.login(f"gerente@{DOMAIN}", pw_manager)
    tech_me = tech.login(f"tecnico@{DOMAIN}", pw_tech)
    both_me = both.login(f"gerente.tecnico@{DOMAIN}", pw_manager)
    tech_id, both_id = tech_me["user"]["id"], both_me["user"]["id"]
    if tech_me["roles"] != ["technician"] or set(both_me["roles"]) != {"manager", "technician"}:
        sys.exit("Los roles del seed no son los esperados (tecnico / gerente.tecnico).")

    today = datetime.now(ZoneInfo("Europe/Madrid")).date()
    plan: list[tuple[str, str, date]] = [
        ("Hoy", tech_id, today),
        ("Atrasada (ayer)", tech_id, today - timedelta(days=1)),
        ("Mañana", tech_id, today + timedelta(days=1)),
        ("Ajena (otro técnico)", both_id, today),
    ]
    print("\nCreando OT por la API (no se borra nada)…")
    created: dict[str, str] = {}
    for label, technician, when in plan:
        status, wo = manager.call(
            "POST",
            "/work-orders",
            {
                "installation_id": demo_id(2),
                "type": "preventive",
                "equipment_ids": [demo_id(3), demo_id(4)],
                "involves_refrigerant": False,
                "has_checklist": True,
                "reason": f"{MARK} {label}",
            },
        )
        if status != 201:
            sys.exit(f"No se pudo crear «{label}» (HTTP {status}): {wo}")
        status, wo = manager.call(
            "POST",
            f"/work-orders/{wo['id']}/transitions/assign",
            {"technician_id": technician, "scheduled_date": when.isoformat()},
        )
        if status != 200:
            sys.exit(f"No se pudo asignar «{label}» (HTTP {status}): {wo}")
        created[label] = wo["id"]
        print(f"  {label:<22} id={wo['id']}  estado={wo['status']}  fecha={wo['scheduled_date']}")

    own = [created[k] for k in ("Hoy", "Atrasada (ayer)", "Mañana")]
    foreign = created["Ajena (otro técnico)"]

    print("\nComprobaciones por la API:")
    status, _ = tech.call("GET", f"/work-orders/{foreign}")
    check(status == 404, "tecnico pide la OT ajena → 404")
    status, page = tech.call("GET", "/work-orders?limit=100")
    ids = {i["id"] for i in page["items"]} if status == 200 else set()
    check(
        set(own) <= ids and foreign not in ids,
        "listado de tecnico: tiene las 3 propias y no la ajena",
    )
    check(
        status == 200 and all(set(i) == ITEM_KEYS for i in page["items"]),
        "listado de tecnico: claves exactas (sin campos de más)",
    )
    status, detail = tech.call("GET", f"/work-orders/{own[0]}")
    check(status == 200 and set(detail) == DETAIL_KEYS, "detalle de tecnico: claves exactas")
    if status == 200:
        check(
            set(detail["installation"]) == INSTALLATION_KEYS,
            "detalle: instalación solo con claves permitidas",
        )
        check(
            all(set(e) == EQUIPMENT_KEYS for e in detail["equipment"]),
            "detalle: equipos solo con claves permitidas (sin número de serie)",
        )
        raw = json.dumps(detail)
        check(
            not any(word in raw for word in FORBIDDEN),
            "detalle: sin NIF, contactos, accesos ni serie",
        )
    status, mine = both.call("GET", f"/work-orders/{own[0]}")
    check(status == 200, "gerente.tecnico ve el detalle de una OT de tecnico (como gerente)")
    check(
        mine is not None and mine["assigned_technician_id"] == tech_id,
        "…y esa OT no es suya (la web no debe ofrecerle «Iniciar intervención»)",
    )

    print("\nResumen")
    print(f"  Comprobaciones automáticas: {sum(results)}/{len(results)} OK")
    print("  Omitido: «Sin fecha» (assign exige scheduled_date; solo cubierto por test unitario).")
    print(f"  Web: http://localhost:3000/technician  (tecnico@{DOMAIN} y gerente.tecnico@{DOMAIN})")
    print(f"  OT ajena para el punto e): /technician/work-orders/{foreign}")
    print("  Ahora, las comprobaciones a mano a 360 px (a a g) de la cabecera de este archivo.")
    if not all(results):
        sys.exit(1)


if __name__ == "__main__":
    main()
