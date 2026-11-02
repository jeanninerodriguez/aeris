"""Envía por SMTP (smtplib, sin SDK de proveedor) el PDF de prueba como adjunto.

Toda la configuración sale del entorno; si falta algo obligatorio, termina con un mensaje claro.
  Obligatorias: SMTP_HOST, SMTP_PORT, SMTP_TLS (true = STARTTLS; false = sin cifrar), EMAIL_FROM,
                EMAIL_TO.
  Opcionales:   SMTP_USER y SMTP_PASSWORD (si están las dos, se hace login),
                PDF_SEND_FILE (por defecto, el PDF del caso de PDF_TARGET_PHOTOS fotos en out/).
"""

import hashlib
import json
import os
import smtplib
import ssl
import sys
from email.message import EmailMessage
from pathlib import Path

import config


def _required(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        sys.exit(f"Falta la variable de entorno {name}.")
    return value


def main() -> int:
    host = _required("SMTP_HOST")
    port = int(_required("SMTP_PORT"))
    tls = _required("SMTP_TLS").lower() in ("1", "true", "yes")
    sender = _required("EMAIL_FROM")
    recipient = _required("EMAIL_TO")
    user = os.environ.get("SMTP_USER", "")
    password = os.environ.get("SMTP_PASSWORD", "")
    pdf = Path(os.environ.get("PDF_SEND_FILE") or
               config.OUT_DIR / f"informe-{config.TARGET_TEST_PHOTOS:02d}-fotos.pdf")
    if not pdf.is_file():
        sys.exit(f"No existe el PDF {pdf}. Ejecuta antes run_cases.py.")

    labels = json.loads((config.ROOT / "assets" / "labels.es.json").read_text(encoding="utf-8"))
    msg = EmailMessage()
    msg["From"], msg["To"], msg["Subject"] = sender, recipient, labels["email_subject"]
    msg.set_content(labels["email_body"])
    payload = pdf.read_bytes()
    msg.add_attachment(payload, maintype="application", subtype="pdf", filename=pdf.name)

    with smtplib.SMTP(host, port, timeout=30) as smtp:
        if tls:
            smtp.starttls(context=ssl.create_default_context())
        if user and password:
            smtp.login(user, password)
        smtp.send_message(msg)
    print(f"Enviado {pdf.name} ({len(payload) / 1024:.0f} KB, SHA-256 {hashlib.sha256(payload).hexdigest()}) "
          f"a {recipient} vía {host}:{port} (TLS: {'sí' if tls else 'no'}, login: "
          f"{'sí' if user and password else 'no'}).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
