"""Punto de entrada: uvicorn aeris.main:app."""

from fastapi import FastAPI

from aeris import __version__
from aeris.auth.router import router as auth_router
from aeris.checklists.router import router as checklists_router
from aeris.config import get_settings
from aeris.customers.router import customers_router, installations_router
from aeris.equipment.router import router as equipment_router
from aeris.errors import register_error_handlers
from aeris.evidence.limits import PhotoBodyLimitMiddleware
from aeris.evidence.router import router as photos_router
from aeris.health import router as health_router
from aeris.logging import configure_logging
from aeris.middleware import RequestContextMiddleware
from aeris.reports.router import router as reports_router
from aeris.signatures.router import router as signatures_router
from aeris.users.router import router as users_router
from aeris.work_orders.router import router as work_orders_router

API_PREFIX = "/api/v1"


def create_app() -> FastAPI:
    configure_logging(get_settings().log_level)
    app = FastAPI(title="Aeris API", version=__version__, openapi_url="/openapi.json")
    # El último que se añade es el más externo: el límite va dentro del contexto de la petición
    # para que su 413 lleve request_id y X-Request-ID.
    app.add_middleware(PhotoBodyLimitMiddleware)
    app.add_middleware(RequestContextMiddleware)
    register_error_handlers(app)
    app.include_router(health_router, prefix=API_PREFIX)
    app.include_router(auth_router, prefix=API_PREFIX)
    app.include_router(customers_router, prefix=API_PREFIX)
    app.include_router(installations_router, prefix=API_PREFIX)
    app.include_router(equipment_router, prefix=API_PREFIX)
    app.include_router(users_router, prefix=API_PREFIX)
    app.include_router(work_orders_router, prefix=API_PREFIX)
    app.include_router(checklists_router, prefix=API_PREFIX)
    app.include_router(signatures_router, prefix=API_PREFIX)
    app.include_router(photos_router, prefix=API_PREFIX)
    app.include_router(reports_router, prefix=API_PREFIX)
    return app


app = create_app()
