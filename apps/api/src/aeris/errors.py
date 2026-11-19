"""Errores coherentes y sin detalles internos: {"error": {code, message, request_id}}."""

import logging
from typing import Any, cast

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.exceptions import HTTPException as StarletteHTTPException

from aeris.logging import request_id_var

logger = logging.getLogger("aeris.errors")

_CODES = {
    400: "bad_request",
    401: "unauthorized",
    403: "forbidden",
    404: "not_found",
    405: "method_not_allowed",
    409: "conflict",
    422: "validation_error",
    429: "too_many_requests",
}


class ErrorDetail(BaseModel):
    code: str
    message: str
    request_id: str | None = None


class ErrorResponse(BaseModel):
    """Forma de todos los errores de la API (para el OpenAPI)."""

    error: ErrorDetail


class ChecklistIncompleteDetail(ErrorDetail):
    """Error 422 `checklist_incomplete` de submit: qué falta, solo códigos y nombres de campo."""

    missing_items: list[str]
    missing_measurements: list[str]


class ChecklistIncompleteResponse(BaseModel):
    error: ChecklistIncompleteDetail


class ApiError(StarletteHTTPException):
    """Error con código estable para el frontend (que lo traduce con sus catálogos).

    `message` repite el código: nunca lleva frases ni detalles internos.
    """

    def __init__(self, status_code: int, code: str, extra: dict[str, Any] | None = None) -> None:
        super().__init__(status_code=status_code, detail=code)
        self.code = code
        # Claves adicionales dentro de "error" (solo datos estructurados, nunca frases).
        self.extra = extra


def error_response(
    status_code: int, code: str, message: str, extra: dict[str, Any] | None = None
) -> JSONResponse:
    body: dict[str, Any] = {
        "error": {"code": code, "message": message, "request_id": request_id_var.get()}
    }
    if extra:
        body["error"].update(extra)
    return JSONResponse(body, status_code=status_code)


async def _http_error(_: Request, exc: Exception) -> JSONResponse:
    exc = cast(StarletteHTTPException, exc)
    code = exc.code if isinstance(exc, ApiError) else _CODES.get(exc.status_code, "http_error")
    message = exc.detail if isinstance(exc.detail, str) else code
    extra = exc.extra if isinstance(exc, ApiError) else None
    return error_response(exc.status_code, code, message, extra)


async def _validation_error(_: Request, exc: Exception) -> JSONResponse:
    exc = cast(RequestValidationError, exc)
    # Solo ubicación y mensaje; nunca el valor recibido.
    fields = [{"loc": [str(p) for p in e["loc"]], "message": str(e["msg"])} for e in exc.errors()]
    return error_response(422, "validation_error", "Datos no válidos.", {"fields": fields})


async def _unhandled_error(_: Request, exc: Exception) -> JSONResponse:
    logger.error("Error no controlado", exc_info=exc)
    return error_response(500, "internal_error", "Error interno del servidor.")


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(StarletteHTTPException, _http_error)
    app.add_exception_handler(RequestValidationError, _validation_error)
    app.add_exception_handler(Exception, _unhandled_error)
