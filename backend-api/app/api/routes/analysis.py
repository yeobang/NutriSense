"""
POST /v1/analysis/run  — trigger analysis run (synchronous MVP, returns run_id)
GET  /v1/analysis/{id} — fetch run status and result

Route handlers — thin layer. Business logic lives in app/services/analysis_service.

Mobile rendering contract (from docs/product/api-contracts.md):
  The app must display result.overall_status verbatim.
  It must NOT re-derive overall_status by counting classifications[].
"""

import logging

from fastapi import APIRouter, HTTPException, status

from app.config import settings
from app.core.auth import CurrentUserId
from app.core.errors import internal_error
from app.core.supabase import get_supabase
from app.schemas.analysis import (
    AnalysisPreviewRequest,
    AnalysisPreviewResponse,
    AnalysisRunCreateResponse,
    AnalysisRunDetail,
)
from app.services.analysis_service import create_analysis_run, get_analysis_result, preview_analysis

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/analysis", tags=["analysis"])


@router.post(
    "/run",
    response_model=AnalysisRunCreateResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Trigger a deterministic analysis of the user's supplement stack",
    responses={
        401: {"description": "Missing or invalid JWT"},
        422: {"description": "User has no supplement logs to analyze"},
        501: {"description": "Analysis engine not yet implemented — see deferred checklist"},
    },
)
async def start_analysis_run(
    user_id: CurrentUserId,
) -> AnalysisRunCreateResponse:
    """
    Asynchronous — returns 202 immediately with analysis_run_id.
    Poll GET /v1/analysis/{id} until status != 'pending'.

    Empty body for MVP: always analyzes all of the user's supplement_logs.
    Future versions may accept supplement_log_ids to scope the analysis.

    The engine applies deterministic rules (rules_version from ANALYSIS_RULES_VERSION env).
    The mobile app must never re-derive overall_status from classifications[].
    """
    logger.info(
        "Analysis run trigger: user=%s rules=%s",
        user_id,
        settings.analysis_rules_version,
    )

    try:
        return await create_analysis_run(
            user_id=user_id,
            supabase=get_supabase(),
            rules_version=settings.analysis_rules_version,
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Unexpected error in start_analysis_run: %s", exc, exc_info=True)
        raise internal_error("Analysis trigger failed")


@router.post(
    "/preview",
    response_model=AnalysisPreviewResponse,
    status_code=status.HTTP_200_OK,
    summary="Preview analysis for a candidate product before saving to the stack",
    responses={
        401: {"description": "Missing or invalid JWT"},
        422: {"description": "candidate_ingredients is empty or malformed"},
    },
)
async def preview_analysis_run(
    body: AnalysisPreviewRequest,
    user_id: CurrentUserId,
) -> AnalysisPreviewResponse:
    """
    Runs the deterministic engine on the candidate product merged with the
    user's current supplement stack. Returns inline — no DB writes.

    Used by the mobile result-summary screen before the user decides to save.
    candidate_nutrient_ids in the response identifies which classification
    items belong to the candidate (vs the existing stack).
    """
    logger.info("Preview analysis trigger: user=%s", user_id)

    try:
        return await preview_analysis(
            candidate_ingredients=[ci.model_dump() for ci in body.candidate_ingredients],
            user_id=user_id,
            supabase=get_supabase(),
            rules_version=settings.analysis_rules_version,
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Unexpected error in preview_analysis_run: %s", exc, exc_info=True)
        raise internal_error("Preview analysis failed")


@router.get(
    "/{run_id}",
    response_model=AnalysisRunDetail,
    status_code=status.HTTP_200_OK,
    summary="Poll for analysis run status and result",
    responses={
        401: {"description": "Missing or invalid JWT"},
        403: {"description": "Run belongs to another user"},
        404: {"description": "analysis_run_id not found"},
        501: {"description": "Analysis engine not yet implemented"},
    },
)
async def get_run_result(
    run_id: str,
    user_id: CurrentUserId,
) -> AnalysisRunDetail:
    """
    Synchronous poll. Returns pending / completed / failed status.
    Mobile should poll every 2 seconds until status != 'pending'.

    When completed, result.overall_status is engine-computed — do not re-derive.
    When failed, result is null and error_message contains a safe generic message.
    """
    logger.info("Analysis result poll: run=%s user=%s", run_id, user_id)

    try:
        return await get_analysis_result(
            run_id=run_id,
            user_id=user_id,
            supabase=get_supabase(),
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Unexpected error in get_run_result: %s", exc, exc_info=True)
        raise internal_error("Result fetch failed")
