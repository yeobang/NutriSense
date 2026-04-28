"""
POST /v1/ai/explain — AI-assisted analysis explanation.

Thin route; business logic in app/services/ai_service.
See docs/product/api-contracts.md and .claude/agents/ai-assistant.md.
"""

import logging

from fastapi import APIRouter, status

from app.core.auth import CurrentUserId
from app.core.errors import internal_error
from app.core.supabase import get_supabase
from app.schemas.ai import (
    AIExplainPreviewRequest,
    AIExplainPreviewResponse,
    AIExplainRequest,
    AIExplainResponse,
)
from app.services.ai_service import explain_analysis, explain_analysis_preview

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/ai", tags=["ai"])


@router.post(
    "/explain",
    response_model=AIExplainResponse,
    status_code=status.HTTP_200_OK,
    summary="Request AI-assisted explanation of an analysis result",
    responses={
        401: {"description": "Missing or invalid JWT"},
        403: {"description": "analysis_run_id belongs to another user"},
        404: {"description": "analysis_run_id not found"},
        422: {"description": "Analysis run is not yet completed"},
        502: {"description": "AI provider error — upstream model unavailable"},
        500: {"description": "Unexpected server error"},
    },
)
async def ai_explain(
    body: AIExplainRequest,
    user_id: CurrentUserId,
) -> AIExplainResponse:
    """
    Assembles user context (profile, stack, analysis result, recent state),
    calls the Claude API, and returns a safety-oriented explanation.

    The disclaimer field in the response must always be rendered by the mobile app.
    The AI response never overrides the deterministic engine's classifications.
    """
    logger.info("POST /v1/ai/explain user=%s run=%s", user_id, body.analysis_run_id)

    try:
        return await explain_analysis(
            request=body,
            user_id=user_id,
            supabase=get_supabase(),
        )
    except Exception:
        raise


@router.post(
    "/explain-preview",
    response_model=AIExplainPreviewResponse,
    status_code=status.HTTP_200_OK,
    summary="Pre-save AI explanation for a candidate product (no analysis_run_id required)",
    responses={
        401: {"description": "Missing or invalid JWT"},
        502: {"description": "AI provider error"},
        500: {"description": "Unexpected server error"},
    },
)
async def ai_explain_preview(
    body: AIExplainPreviewRequest,
    user_id: CurrentUserId,
) -> AIExplainPreviewResponse:
    """
    Used by the mobile result-summary screen before the user has saved the
    candidate to their stack. Backend internally re-runs the analysis preview
    (so the AI sees a consistent classification) and asks Gemini for a
    safety-oriented explanation. Nothing is persisted.
    """
    logger.info(
        "POST /v1/ai/explain-preview user=%s candidates=%d",
        user_id,
        len(body.candidate_ingredients),
    )
    return await explain_analysis_preview(
        request=body,
        user_id=user_id,
        supabase=get_supabase(),
    )
