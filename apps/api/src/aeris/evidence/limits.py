"""Tope del cuerpo de la subida de fotos (middleware ASGI).

FastAPI lee y descompone el multipart ANTES de resolver las dependencias, así que un límite
dentro del endpoint llegaría tarde (el cuerpo ya estaría en memoria o en disco). Este middleware
mira solo `POST /api/v1/work-orders/{id}/photos`: responde 413 `photo_too_large` si el
`Content-Length` ya supera el tope y, si no lo declara (chunked) o miente, corta la lectura al
pasarse y responde 413 en lugar de lo que conteste la aplicación. El resto de rutas no se toca.
"""

import re

from starlette.types import ASGIApp, Message, Receive, Scope, Send

from aeris.errors import error_response
from aeris.evidence.image import MAX_PHOTO_BYTES

# Margen para las cabeceras multipart y los campos `sha256` y `captured_at`.
MULTIPART_OVERHEAD = 16_384
MAX_BODY_BYTES = MAX_PHOTO_BYTES + MULTIPART_OVERHEAD
_PHOTO_UPLOAD = re.compile(r"^/api/v1/work-orders/[^/]+/photos$")


class PhotoBodyLimitMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] != "http"
            or scope["method"] != "POST"
            or not _PHOTO_UPLOAD.match(scope["path"])
        ):
            await self.app(scope, receive, send)
            return

        declared = dict(scope["headers"]).get(b"content-length", b"").decode("latin-1")
        if declared.isdigit() and int(declared) > MAX_BODY_BYTES:
            await self._too_large(scope, receive, send)
            return

        received = 0
        exceeded = False

        async def limited_receive() -> Message:
            nonlocal received, exceeded
            if exceeded:
                return {"type": "http.disconnect"}
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > MAX_BODY_BYTES:
                    exceeded = True
                    return {"type": "http.disconnect"}
            return message

        async def guarded_send(message: Message) -> None:
            if not exceeded:  # tras pasarse, lo que conteste la aplicación se descarta
                await send(message)

        try:
            await self.app(scope, limited_receive, guarded_send)
        except Exception:
            if not exceeded:
                raise
        if exceeded:
            await self._too_large(scope, receive, send)

    @staticmethod
    async def _too_large(scope: Scope, receive: Receive, send: Send) -> None:
        response = error_response(413, "photo_too_large", "La foto es demasiado grande.")
        await response(scope, receive, send)
