"""GET /api/v1/health: estado de la API y de la base de datos."""

import asyncio
import logging
from concurrent.futures import ThreadPoolExecutor
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import Engine, text

from aeris import __version__
from aeris.config import Settings, get_settings
from aeris.db import get_engine

logger = logging.getLogger("aeris.health")
router = APIRouter(tags=["health"])

# Ejecutor propio y acotado: un hilo bloqueado en DNS o TCP no se puede cancelar, y así no ocupa el
# ejecutor por defecto del bucle ni se acumula sin límite (con 4 colgados, /health responde 503).
_DB_CHECK_EXECUTOR = ThreadPoolExecutor(max_workers=4, thread_name_prefix="health-db")


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    database: Literal["up", "down"]
    version: str


def _check_database(engine: Engine) -> None:
    with engine.connect() as conn:
        conn.execute(text("SELECT 1"))


@router.get(
    "/health",
    response_model=HealthResponse,
    responses={503: {"model": HealthResponse, "description": "Base de datos no disponible"}},
    summary="Estado de la API",
)
async def health(
    engine: Annotated[Engine, Depends(get_engine)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> HealthResponse | JSONResponse:
    # La resolución del nombre y el connect de libpq bloquean y no se pueden cancelar: el límite es
    # externo, sobre un hilo. Si vence, el hilo acaba solo cuando libpq termina (connect_timeout).
    try:
        await asyncio.wait_for(
            asyncio.get_running_loop().run_in_executor(_DB_CHECK_EXECUTOR, _check_database, engine),
            timeout=settings.health_db_timeout_s,
        )
    except TimeoutError:
        logger.error("Health: la base de datos no responde en %s s", settings.health_db_timeout_s)
        return _degraded()
    except Exception:
        logger.error("Health: la base de datos no responde", exc_info=True)
        return _degraded()
    return HealthResponse(status="ok", database="up", version=__version__)


def _degraded() -> JSONResponse:
    body = HealthResponse(status="degraded", database="down", version=__version__)
    return JSONResponse(body.model_dump(), status_code=503)
