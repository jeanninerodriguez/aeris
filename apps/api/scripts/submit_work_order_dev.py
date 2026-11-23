"""Herramienta de desarrollo: lleva una OT iniciada a «Pendiente de aprobación» (T6, submit).

Solo para local. Inicia sesión como tecnico@demo-a.test a través de la API (contraseña de
SEED_PASSWORD_TECHNICIAN, del entorno o del .env de la raíz), ejecuta la transición submit y
muestra el estado final. Nada de SQL directo: pasan la máquina de estados y la auditoría.

    cd apps/api
    uv run python scripts/submit_work_order_dev.py <id-de-la-OT> [--api-url http://127.0.0.1:8000]

Condiciones:
- Se niega a ejecutarse si AERIS_ENV no vale exactamente «local» o si la URL de la API no es de
  loopback (la cookie de sesión es Secure y aquí se envía a mano, por eso solo en loopback).
- No imprime contraseñas ni cookies, y no las guarda en disco.
- Si la API responde con error muestra el código y el mensaje y termina con error, sin reintentar.
- Cierra siempre la sesión (logout), también cuando submit falla.

Antes de enviar, lee el checklist de la OT (GET). Si la OT lo lleva (200), lo rellena con todos los
ítems en «ok» y mediciones fijas (PUT) y luego envía; si no lo lleva (404 checklist_not_found),
envía directamente.

Luego sube las fotos que falten hasta 3 (JPEG mínimos generados aquí, no decodificables: solo
cumplen las reglas de la API; requiere que el almacenamiento S3 esté en marcha y configurado).
Después firma la OT (POST /signature) con el nombre «Técnico demo», el cargo «Técnico» y un PNG
mínimo generado aquí; si la OT ya estaba firmada (409 already_signed), continúa con el envío.

AVISO: submit comprueba el checklist, las 3 fotos y la firma, pero todavía NO comprueba la próxima
acción (T6 del Documento Maestro); llega en etapas posteriores y este script no la ejercita.
"""

import argparse
import base64
import hashlib
import ipaddress
import os
import struct
import sys
import uuid
import zlib
from collections.abc import Mapping, Sequence
from http.cookies import SimpleCookie
from typing import Any
from urllib.parse import urlsplit

import httpx

API_PREFIX = "/api/v1"
TECHNICIAN_EMAIL = "tecnico@demo-a.test"
TIMEOUT_S = 10.0
# Mediciones fijas con las que se rellena el checklist de desarrollo.
DEV_MEASUREMENTS = {"supply_air_temp_c": 12, "return_air_temp_c": 24, "air_speed_ms": 2.5}
MIN_PHOTOS = 3  # mínimo que exigen la firma, submit y approve
DEV_SIGNER_NAME = "Técnico demo"
DEV_SIGNER_ROLE = "Técnico"


def _png_chunk(kind: bytes, data: bytes = b"") -> bytes:
    crc = zlib.crc32(kind + data) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", crc)


def dev_signature_png() -> bytes:
    """PNG mínimo de 1x1 píxel blanco (RGB 8 bits), solo con la librería estándar."""
    header = struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0)
    idat = zlib.compress(b"\x00\xff\xff\xff")  # filtro 0 + un píxel RGB
    return (
        b"\x89PNG\r\n\x1a\n"
        + _png_chunk(b"IHDR", header)
        + _png_chunk(b"IDAT", idat)
        + _png_chunk(b"IEND")
    )


def dev_photo_jpeg(seed: int) -> bytes:
    """JPEG estructuralmente válido de 8x8 (gris, 1 componente), distinto para cada `seed`.

    Solo pasa las reglas de la API (`sanitize_jpeg` no descomprime): sus datos de imagen no son
    decodificables, así que ningún navegador la dibujará. Es para tener las 3 fotos mínimas en
    datos de desarrollo; las fotos reales se hacen desde el móvil.
    """

    def segment(marker: int, payload: bytes) -> bytes:
        return bytes([0xFF, marker]) + struct.pack(">H", len(payload) + 2) + payload

    return b"".join(
        (
            b"\xff\xd8",
            segment(0xE0, b"JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"),
            segment(0xDB, b"\x00" + b"\x10" * 64),
            segment(0xC0, struct.pack(">BHHB", 8, 8, 8, 1) + b"\x01\x11\x00"),
            segment(0xC4, b"\x00" + b"\x01" + b"\x00" * 15 + b"\x00"),
            segment(0xDA, b"\x01\x01\x00\x00\x3f\x00"),
            bytes([1 + seed % 200, 1 + (seed // 200) % 200, 0x34, 0xFF, 0x00, 0x56]),
            b"\xff\xd9",
        )
    )


def signature_body() -> dict[str, str]:
    return {
        "signer_name": DEV_SIGNER_NAME,
        "signer_role": DEV_SIGNER_ROLE,
        "signature_png": base64.b64encode(dev_signature_png()).decode("ascii"),
    }


def is_loopback_url(url: str) -> bool:
    host = urlsplit(url).hostname or ""
    if host == "localhost":
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


def check_environment(env: Mapping[str, str], api_url: str) -> str:
    """Valida entorno y URL; devuelve la contraseña del técnico."""
    if env.get("AERIS_ENV") != "local":
        raise SystemExit("Este script solo se ejecuta con AERIS_ENV=local.")
    if urlsplit(api_url).scheme not in ("http", "https") or not is_loopback_url(api_url):
        raise SystemExit("La URL de la API debe ser de loopback (127.0.0.1, ::1 o localhost).")
    password = env.get("SEED_PASSWORD_TECHNICIAN", "")
    if not password:
        raise SystemExit("Falta SEED_PASSWORD_TECHNICIAN.")
    return password


def error_text(response: httpx.Response) -> str:
    """«HTTP <código> · <code>: <message>» a partir de {"error": {...}}; nunca el cuerpo crudo."""
    try:
        err = response.json()["error"]
        return f"HTTP {response.status_code} · {err['code']}: {err['message']}"
    except (ValueError, KeyError, TypeError):
        return f"HTTP {response.status_code} · respuesta sin el formato de error esperado"


def checklist_fill_body(checklist: Mapping[str, Any]) -> dict[str, Any]:
    """Cuerpo del PUT que deja el checklist completo: todos los ítems en «ok» y las mediciones."""
    answers = [{"item_code": item["code"], "result": "ok"} for item in checklist["items"]]
    return {"answers": answers, **DEV_MEASUREMENTS}


def error_code(response: httpx.Response) -> str | None:
    """Código de {"error": {"code": ...}} o None si el cuerpo no tiene ese formato."""
    try:
        code = response.json()["error"]["code"]
    except (ValueError, KeyError, TypeError):
        return None
    return code if isinstance(code, str) else None


def cookie_values(response: httpx.Response, names: Sequence[str]) -> dict[str, str]:
    jar: SimpleCookie = SimpleCookie()
    for header in response.headers.get_list("set-cookie"):
        jar.load(header)
    return {n: jar[n].value for n in names if n in jar}


def run(
    work_order_id: uuid.UUID,
    api_url: str,
    password: str,
    session_cookie: str,
    csrf_cookie: str,
    csrf_header: str,
) -> int:
    base = api_url.rstrip("/") + API_PREFIX
    # Sin jar: las cookies Secure no viajarían por http; se envían a mano y viven solo en memoria.
    with httpx.Client(timeout=TIMEOUT_S, follow_redirects=False) as client:
        try:
            login = client.post(
                f"{base}/auth/login", json={"email": TECHNICIAN_EMAIL, "password": password}
            )
        except httpx.HTTPError as exc:
            print(f"No se pudo conectar con la API ({type(exc).__name__}). ¿Está arrancada?")
            return 1
        if login.status_code != 200:
            print(f"Login: {error_text(login)}")
            return 1
        cookies = cookie_values(login, (session_cookie, csrf_cookie))
        if len(cookies) != 2:
            print("Login: la API no devolvió las cookies de sesión y CSRF.")
            return 1
        headers = {
            "Cookie": "; ".join(f"{k}={v}" for k, v in cookies.items()),
            csrf_header: cookies[csrf_cookie],
        }
        status = 1
        try:
            wo_url = f"{base}/work-orders/{work_order_id}"
            current = client.get(f"{wo_url}/checklist", headers=headers)
            if current.status_code == 200:
                saved = client.put(
                    f"{wo_url}/checklist", json=checklist_fill_body(current.json()), headers=headers
                )
                if saved.status_code != 200:
                    print(f"Checklist: {error_text(saved)}")
                    return 1
                print("Checklist rellenado (todos los ítems en ok y las tres mediciones).")
            elif current.status_code == 404 and error_code(current) == "checklist_not_found":
                print("La OT no lleva checklist: se envía directamente.")
            else:
                print(f"Checklist: {error_text(current)}")
                return 1
            listed = client.get(f"{wo_url}/photos", headers=headers)
            if listed.status_code != 200:
                print(f"Fotos: {error_text(listed)}")
                return 1
            have = len(listed.json())
            for seed in range(have, MIN_PHOTOS):
                data = dev_photo_jpeg(seed)
                sent = client.post(
                    f"{wo_url}/photos",
                    files={"file": ("foto.jpg", data, "image/jpeg")},
                    data={"sha256": hashlib.sha256(data).hexdigest()},
                    headers=headers,
                )
                if sent.status_code not in (200, 201):
                    print(f"Fotos: {error_text(sent)}")
                    return 1
            if have < MIN_PHOTOS:
                print(f"Subidas {MIN_PHOTOS - have} fotos de prueba (hasta {MIN_PHOTOS}).")
            signed = client.post(f"{wo_url}/signature", json=signature_body(), headers=headers)
            if signed.status_code == 201:
                print("OT firmada.")
            elif signed.status_code == 409 and error_code(signed) == "already_signed":
                print("La OT ya estaba firmada: se continúa con el envío.")
            else:
                print(f"Firma: {error_text(signed)}")
                return 1
            result = client.post(f"{wo_url}/transitions/submit", headers=headers)
            if result.status_code == 200:
                body = result.json()
                print(
                    f"OT {body.get('id')}: estado {body.get('status')}, "
                    f"enviada {body.get('submitted_at')}."
                )
                status = 0
            else:
                print(f"Submit: {error_text(result)}")
        except httpx.HTTPError as exc:
            print(f"Submit: fallo de conexión ({type(exc).__name__}).")
        finally:
            try:
                out = client.post(f"{base}/auth/logout", headers=headers)
                if out.status_code != 204:
                    print(f"Logout: {error_text(out)}")
            except httpx.HTTPError as exc:
                print(f"Logout: fallo de conexión ({type(exc).__name__}).")
        return status


def main(argv: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Envía a aprobación una OT iniciada (solo local).")
    parser.add_argument("work_order_id", type=uuid.UUID, help="id de la OT")
    parser.add_argument(
        "--api-url",
        default=f"http://127.0.0.1:{os.environ.get('API_PORT', '8000')}",
        help="URL base de la API (solo loopback)",
    )
    args = parser.parse_args(sys.argv[1:] if argv is None else argv)

    # Settings lee el entorno del proceso y el .env de la raíz.
    from aeris.config import get_settings

    settings = get_settings()
    password = check_environment(
        {
            "AERIS_ENV": settings.aeris_env,
            "SEED_PASSWORD_TECHNICIAN": settings.seed_password_technician.get_secret_value(),
        },
        args.api_url,
    )
    raise SystemExit(
        run(
            args.work_order_id,
            args.api_url,
            password,
            settings.session_cookie_name,
            settings.csrf_cookie_name,
            settings.csrf_header_name,
        )
    )


if __name__ == "__main__":
    main()
