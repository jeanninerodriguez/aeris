"""GET /api/v1/health: estado de la API y de la base de datos."""

import logging
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import Engine, text

from aeris import __version__
from aeris.db import get_engine

logger = logging.getLogger("aeris.health")
router = APIRouter(tags=["health"])


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    database: Literal["up", "down"]
    version: str


@router.get(
    "/health",
    response_model=HealthResponse,
    responses={503: {"model": HealthResponse, "description": "Base de datos no disponible"}},
    summary="Estado de la API",
)
def health(engine: Annotated[Engine, Depends(get_engine)]) -> HealthResponse | JSONResponse:
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception:
        logger.error("Health: la base de datos no responde", exc_info=True)
        body = HealthResponse(status="degraded", database="down", version=__version__)
        return JSONResponse(body.model_dump(), status_code=503)
    return HealthResponse(status="ok", database="up", version=__version__)
