"""
Account lifecycle routes — data export + hard delete.

Closes B015 (PIPA / GDPR right-to-erasure + portable export). All routes
require a valid JWT; the user_id is taken from the token, never from the
request body, so a user cannot export or delete another account.

  GET    /v1/account/export   — portable JSON snapshot of all user-owned rows
  DELETE /v1/account          — hard delete via Supabase admin (cascade chain
                                clears every user-owned table)

Mobile call sequence for deletion:
  1. user confirms in settings modal
  2. mobile re-auths (collect password — handled client-side)
  3. mobile DELETE /v1/account
  4. on 204, mobile clears local session + storage + navigates to /onboarding
"""

from __future__ import annotations

import logging
from typing import Any

from fastapi import APIRouter, status
from fastapi.responses import JSONResponse, Response

from app.core.auth import CurrentUserId
from app.core.supabase import get_supabase
from app.services.account_service import delete_account, export_account_data

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/account", tags=["account"])


@router.get(
    "/export",
    status_code=status.HTTP_200_OK,
    summary="Export every user-owned row as portable JSON (PIPA / GDPR)",
    responses={
        401: {"description": "Missing or invalid JWT"},
        500: {"description": "Unexpected server error"},
    },
)
async def export_account(user_id: CurrentUserId) -> JSONResponse:
    """
    Returns the full export as application/json.

    The response is large for long-running users (~MB for 7 years of
    wearable data). Mobile writes it to FileSystem and offers it via the
    OS share sheet — we do NOT page or stream because the export must be a
    single coherent document the user can hand to a clinician or another
    service.

    Includes a Content-Disposition header so any browser-style caller
    (e.g. a web export later) prompts a download.
    """
    logger.info("GET /v1/account/export user=%s", user_id)
    payload: dict[str, Any] = export_account_data(
        user_id=user_id, supabase=get_supabase()
    )
    return JSONResponse(
        content=payload,
        headers={
            "Content-Disposition": (
                f'attachment; filename="nutrisense-export-{user_id}.json"'
            ),
        },
    )


@router.delete(
    "",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete the authenticated user's account permanently",
    responses={
        204: {"description": "User and every user-owned row deleted (CASCADE)"},
        401: {"description": "Missing or invalid JWT"},
        500: {"description": "Supabase admin call failed"},
    },
)
async def delete_account_route(user_id: CurrentUserId) -> Response:
    """
    Hard delete via Supabase auth admin. The DB's ON DELETE CASCADE chain
    handles every user-owned row downstream of `auth.users`. No body.

    Idempotent on a missing user — supabase-py raises if the user doesn't
    exist, and we let the 500 propagate; the mobile app should already have
    cleared local state by the time it retries.
    """
    logger.info("DELETE /v1/account user=%s", user_id)
    delete_account(user_id=user_id, supabase=get_supabase())
    return Response(status_code=status.HTTP_204_NO_CONTENT)
