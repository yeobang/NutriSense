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

from fastapi import APIRouter, Request, status
from fastapi.responses import JSONResponse, Response

from app.core.auth import CurrentUserId
from app.core.supabase import get_supabase
from app.schemas.consent import (
    ConsentListResponse,
    ConsentRecord,
    ConsentRecordRequest,
    ProfileAuditListResponse,
    ProfileAuditRecord,
)
from app.services.account_service import delete_account, export_account_data
from app.services.consent_service import (
    list_consents,
    list_profile_audit,
    record_consent,
)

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


# ---------------------------------------------------------------------------
# Consent log (B016 — PIPA / GDPR consent record)
# ---------------------------------------------------------------------------


@router.post(
    "/consents",
    response_model=ConsentRecord,
    status_code=status.HTTP_201_CREATED,
    summary="Record one consent event (accept / withdraw)",
    responses={
        201: {"description": "Event appended to user_consents"},
        401: {"description": "Missing or invalid JWT"},
        422: {"description": "Unknown scope or invalid version string"},
        500: {"description": "Supabase insert failed"},
    },
)
async def record_consent_route(
    body: ConsentRecordRequest,
    user_id: CurrentUserId,
    request: Request,
) -> ConsentRecord:
    """
    Append one consent event. IP + user-agent are captured from the request
    server-side — never from the request body, so a client can't backdate
    or forge legal evidence.

    Withdrawal is a separate POST with action='withdrawn'; the API does NOT
    expose UPDATE / DELETE on this table.
    """
    ip_address = request.client.host if request.client else None
    user_agent = request.headers.get("user-agent")
    row = record_consent(
        user_id=user_id,
        scope=body.scope,
        version=body.version,
        action=body.action,
        ip_address=ip_address,
        user_agent=user_agent,
        supabase=get_supabase(),
    )
    return ConsentRecord(**row)


@router.get(
    "/consents",
    response_model=ConsentListResponse,
    status_code=status.HTTP_200_OK,
    summary="Full append-only consent history for the authenticated user",
    responses={
        401: {"description": "Missing or invalid JWT"},
    },
)
async def list_consents_route(user_id: CurrentUserId) -> ConsentListResponse:
    rows = list_consents(user_id=user_id, supabase=get_supabase())
    return ConsentListResponse(records=[ConsentRecord(**r) for r in rows])


@router.get(
    "/audit/profile",
    response_model=ProfileAuditListResponse,
    status_code=status.HTTP_200_OK,
    summary="Profile change audit log (append-only, written by DB trigger)",
    responses={
        401: {"description": "Missing or invalid JWT"},
    },
)
async def list_profile_audit_route(
    user_id: CurrentUserId,
) -> ProfileAuditListResponse:
    """
    Returns every field-level diff the DB trigger has written for this user
    in descending changed_at order. The user is entitled to see their own
    record — RLS on the table enforces this, the service-role client here
    just provides a stable consumer.
    """
    rows = list_profile_audit(user_id=user_id, supabase=get_supabase())
    return ProfileAuditListResponse(
        records=[ProfileAuditRecord(**r) for r in rows]
    )
