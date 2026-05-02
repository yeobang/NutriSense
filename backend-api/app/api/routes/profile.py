"""
GET /v1/profile  — fetch current user profile
PUT /v1/profile  — partial-update user profile

Thin route layer; business logic in app/services/profile_service.
"""

import logging

from fastapi import APIRouter, status

from app.core.auth import CurrentUserId
from app.core.errors import internal_error
from app.core.supabase import get_supabase
from app.schemas.profile import ProfileResponse, ProfileUpdateRequest
from app.services.profile_service import get_profile, update_profile

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/profile", tags=["profile"])


@router.get(
    "",
    response_model=ProfileResponse,
    status_code=status.HTTP_200_OK,
    summary="Get current user profile (demographics, life-stage, goals, language)",
    responses={
        401: {"description": "Missing or invalid JWT"},
        404: {"description": "Profile not found — user has not completed onboarding"},
        500: {"description": "Unexpected server error"},
    },
)
async def read_profile(user_id: CurrentUserId) -> ProfileResponse:
    """
    Returns the authenticated user's profile row.

    date_of_birth, gender, life_stage, and goals are inputs to analysis context.
    preferred_language is included in consultation report exports.
    """
    logger.info("GET /v1/profile user=%s", user_id)
    try:
        return await get_profile(user_id=user_id, supabase=get_supabase())
    except Exception:
        raise


@router.put(
    "",
    response_model=ProfileResponse,
    status_code=status.HTTP_200_OK,
    summary="Partial-update user profile",
    responses={
        401: {"description": "Missing or invalid JWT"},
        404: {"description": "Profile not found — user has not completed onboarding"},
        422: {"description": "Invalid field value (e.g. unknown life_stage)"},
        500: {"description": "Unexpected server error"},
    },
)
async def write_profile(
    body: ProfileUpdateRequest,
    user_id: CurrentUserId,
) -> ProfileResponse:
    """
    Partial update — only fields included in the request body are modified.
    Omitting a field is a no-op for that column.

    After a successful update the full updated profile is returned.
    """
    logger.info(
        "PUT /v1/profile user=%s fields=%s",
        user_id,
        [k for k, v in body.model_dump().items() if v is not None],
    )
    try:
        return await update_profile(
            user_id=user_id,
            request=body,
            supabase=get_supabase(),
        )
    except Exception:
        raise
