from __future__ import annotations

import logging

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.config import settings
from app.routers import health
from app.api.routes import account, evidence, ocr, supplements, analysis, profile, reports, ai, recovery, notifications, workouts

logging.basicConfig(
    level=getattr(logging, settings.log_level.upper(), logging.INFO),
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)

logger = logging.getLogger(__name__)

app = FastAPI(
    title="NutriSense Backend API",
    version="1.0.0",
    description=(
        "Deterministic analysis, OCR normalization, and scoring service for NutriSense. "
        "All business rules live here — not in the mobile app. "
        "See docs/product/engine-rules.md for scoring and classification rules."
    ),
    docs_url="/docs" if settings.app_env != "production" else None,
    redoc_url=None,
)


# ---------------------------------------------------------------------------
# Global exception handlers — enforce the canonical error shape:
#   {"error": {"code": "...", "message": "...", "details": {}}}
#
# Mobile clients switch on `error.code`, never on HTTP status alone.
# These handlers ensure every error — including FastAPI internals — uses
# the same envelope.
# ---------------------------------------------------------------------------


@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException) -> JSONResponse:
    """
    Wrap bare HTTPException.detail in the canonical error envelope when the
    detail field is a plain string (FastAPI internals, 405, 415, etc.).
    Our own structured errors (raised via app/core/errors.py) already carry
    a dict detail — pass those through unchanged.
    """
    if isinstance(exc.detail, dict) and "error" in exc.detail:
        # Already wrapped by app/core/errors.py helpers — propagate as-is.
        body = exc.detail
    elif isinstance(exc.detail, str):
        body = {
            "error": {
                "code": "HTTP_ERROR",
                "message": exc.detail,
                "details": {},
            }
        }
    else:
        # Unexpected shape — wrap defensively.
        body = {
            "error": {
                "code": "HTTP_ERROR",
                "message": str(exc.detail),
                "details": {},
            }
        }
    return JSONResponse(status_code=exc.status_code, content=body, headers=getattr(exc, "headers", None))


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    """
    Pydantic v2 request validation errors — convert FastAPI's default
    {"detail": [...]} to the canonical {"error": {...}} shape.
    """
    # Surface each field error as a details entry keyed by field location.
    details: dict[str, str] = {}
    for err in exc.errors():
        loc = ".".join(str(p) for p in err.get("loc", []) if p != "body")
        details[loc or "request"] = err.get("msg", "invalid value")

    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={
            "error": {
                "code": "VALIDATION_ERROR",
                "message": "Request body failed validation",
                "details": details,
            }
        },
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """
    Catch-all for unhandled exceptions. Logs the full traceback and returns
    a 500 with the canonical error shape — never leaking internal details.
    """
    logger.error(
        "Unhandled exception on %s %s: %s",
        request.method,
        request.url.path,
        exc,
        exc_info=True,
    )
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "error": {
                "code": "INTERNAL_ERROR",
                "message": "An unexpected error occurred",
                "details": {},
            }
        },
    )

# ---------------------------------------------------------------------------
# Health check — no version prefix, no auth.
# Used by load balancers, CI smoke tests, and uptime monitors.
# ---------------------------------------------------------------------------
app.include_router(health.router)

# ---------------------------------------------------------------------------
# Versioned API — all user-facing routes carry the /v1/ prefix.
#
# Breaking changes (field removal, type change, behavior change) require
# a new prefix (/v2/) and a portfolio-log.md entry.
# Additive changes (new optional fields) do not require a new version.
#
# Route map:
#   POST /v1/ocr/normalize          → app/api/routes/ocr.py
#   POST /v1/supplements/log        → app/api/routes/supplements.py  [DEFERRED]
#   POST /v1/analysis/run           → app/api/routes/analysis.py     [DEFERRED]
#   GET  /v1/analysis/{id}          → app/api/routes/analysis.py     [DEFERRED]
# ---------------------------------------------------------------------------
_V1 = "/v1"

app.include_router(ocr.router, prefix=_V1)
app.include_router(evidence.router, prefix=_V1)
app.include_router(supplements.router, prefix=_V1)
app.include_router(analysis.router, prefix=_V1)
app.include_router(profile.router, prefix=_V1)
app.include_router(reports.router, prefix=_V1)
app.include_router(ai.router, prefix=_V1)
app.include_router(recovery.router, prefix=_V1)
app.include_router(account.router, prefix=_V1)
app.include_router(notifications.router, prefix=_V1)
app.include_router(workouts.router, prefix=_V1)

# Route map (all active):
#   GET  /health                              → app/routers/health.py
#   POST /v1/ocr/normalize                    → app/api/routes/ocr.py
#   GET  /v1/supplements/catalog              → app/api/routes/supplements.py
#   POST /v1/supplements/log                  → app/api/routes/supplements.py
#   POST /v1/analysis/run                     → app/api/routes/analysis.py
#   GET  /v1/analysis/{id}                    → app/api/routes/analysis.py
#   GET  /v1/profile                          → app/api/routes/profile.py
#   PUT  /v1/profile                          → app/api/routes/profile.py
#   POST /v1/reports/{analysis_run_id}        → app/api/routes/reports.py
#   GET  /v1/reports/{analysis_run_id}        → app/api/routes/reports.py
#   POST /v1/workouts/sessions                → app/api/routes/workouts.py
#   GET  /v1/workouts/sessions                → app/api/routes/workouts.py
#   POST /v1/workouts/import/fit              → app/api/routes/workouts.py
#   GET  /v1/workouts/efficiency/trend        → app/api/routes/workouts.py
#   POST /v1/workouts/efficiency/compute      → app/api/routes/workouts.py
