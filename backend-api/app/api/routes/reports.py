"""
POST /v1/reports/{analysis_run_id}  — create (or return existing) consultation report
GET  /v1/reports/{analysis_run_id}  — fetch existing consultation report

A ConsultationReport is an immutable, export-ready snapshot derived from a
completed analysis_run. It is intended for handoff to a pharmacist or clinician.

POST is idempotent: calling it twice for the same analysis_run_id returns the
same report_id without duplicating the row.

Thin route layer; business logic in app/services/report_service.
"""

import logging

from fastapi import APIRouter, status

from app.core.auth import CurrentUserId
from app.core.errors import internal_error
from app.core.supabase import get_supabase
from app.schemas.report import ConsultationReportResponse, CreateReportResponse
from app.services.report_service import (
    create_consultation_report,
    get_consultation_report,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/reports", tags=["reports"])


@router.post(
    "/{analysis_run_id}",
    response_model=CreateReportResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a consultation report from a completed analysis run",
    responses={
        401: {"description": "Missing or invalid JWT"},
        403: {"description": "Analysis run belongs to a different user"},
        404: {"description": "Analysis run not found"},
        422: {"description": "Analysis run not yet completed"},
        500: {"description": "Unexpected server error"},
    },
)
async def create_report(
    analysis_run_id: str,
    user_id: CurrentUserId,
) -> CreateReportResponse:
    """
    Derive and store an immutable consultation report from a completed analysis run.

    The report_snapshot is a frozen, formatted view of the analysis_result,
    enriched with the user's life_stage at time of generation.

    Idempotent: if a report already exists for this analysis_run_id, the
    existing report_id is returned (no duplicate row is created).

    The report is ready to render or export immediately after creation.
    To generate a shareable link, call POST /v1/reports/{report_id}/share
    (not yet implemented).
    """
    logger.info(
        "POST /v1/reports/%s user=%s", analysis_run_id, user_id
    )
    try:
        return await create_consultation_report(
            analysis_run_id=analysis_run_id,
            user_id=user_id,
            supabase=get_supabase(),
        )
    except Exception:
        raise


@router.get(
    "/{analysis_run_id}",
    response_model=ConsultationReportResponse,
    status_code=status.HTTP_200_OK,
    summary="Fetch an existing consultation report",
    responses={
        401: {"description": "Missing or invalid JWT"},
        403: {"description": "Report belongs to a different user"},
        404: {"description": "No report exists for this analysis_run_id — call POST first"},
        500: {"description": "Unexpected server error"},
    },
)
async def get_report(
    analysis_run_id: str,
    user_id: CurrentUserId,
) -> ConsultationReportResponse:
    """
    Fetch the consultation report for a given analysis_run_id.

    Returns the full report_snapshot which can be rendered or exported.
    All strings in report_snapshot are i18n keys — no raw health advice text.

    share_token is null until the user requests a shareable link.
    """
    logger.info(
        "GET /v1/reports/%s user=%s", analysis_run_id, user_id
    )
    try:
        return await get_consultation_report(
            analysis_run_id=analysis_run_id,
            user_id=user_id,
            supabase=get_supabase(),
        )
    except Exception:
        raise
