"""Logs estructurados (JSON, una línea por evento) con request_id y tenant_id."""

import json
import logging
import re
import sys
from contextvars import ContextVar
from datetime import UTC, datetime

from sqlalchemy.exc import SQLAlchemyError

request_id_var: ContextVar[str | None] = ContextVar("request_id", default=None)
# Lo fija la autenticación (aeris.auth.deps) al resolver la sesión; sin sesión no aparece.
tenant_id_var: ContextVar[str | None] = ContextVar("tenant_id", default=None)

_EXTRA_FIELDS = (
    "method",
    "path",
    "status",
    "duration_ms",
    "event",
    "reason",
    "user_id",
    "image_id",
)


def _scrub_db_errors(text: str, exc: BaseException | None) -> str:
    """Quita de un traceback el texto de los errores de BD (sentencia, valores, detalle).

    SQLAlchemy y el driver pueden incluir `[SQL: ...]`, `[parameters: ...]` o un DETAIL con los
    valores (email, hash del token). Se deja solo el nombre de la clase.
    """
    seen: set[int] = set()
    while exc is not None and id(exc) not in seen:
        seen.add(id(exc))
        if isinstance(exc, SQLAlchemyError):
            for err in (exc, getattr(exc, "orig", None)):
                message = str(err) if err is not None else ""
                if message:
                    text = text.replace(message, f"<{type(err).__name__}: detalle omitido>")
        exc = exc.__cause__ or exc.__context__
    text = re.sub(r"\[SQL:.*?\]\n", "[SQL omitido]\n", text, flags=re.DOTALL)
    return re.sub(r"\[parameters:.*?\]\n", "", text, flags=re.DOTALL)


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        data: dict[str, object] = {
            "ts": datetime.fromtimestamp(record.created, UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        if (request_id := request_id_var.get()) is not None:
            data["request_id"] = request_id
        if (tenant_id := tenant_id_var.get()) is not None:
            data["tenant_id"] = tenant_id
        for field in _EXTRA_FIELDS:
            if hasattr(record, field):
                data[field] = getattr(record, field)
        if record.exc_info:
            # Solo a los logs del servidor; nunca se envía al cliente.
            data["exception"] = _scrub_db_errors(
                self.formatException(record.exc_info), record.exc_info[1]
            )
        return json.dumps(data, ensure_ascii=False)


def configure_logging(level: str = "INFO") -> None:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(level.upper())
    # Uvicorn ya registra el acceso con nuestro middleware; evitamos duplicados sin request_id.
    logging.getLogger("uvicorn.access").disabled = True
    for name in ("uvicorn", "uvicorn.error"):
        logging.getLogger(name).handlers = []
        logging.getLogger(name).propagate = True
