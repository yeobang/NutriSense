"""Routes for the recovery / wearable stream.

  POST /v1/wearable/rollups   — mobile uploads per-day HealthKit rollups
  POST /v1/recovery/analyze   — run the deterministic recovery analyzer for a day
  GET  /v1/recovery/today     — latest persisted recovery summary

Business logic lives in `app.services.recovery_service`. The deterministic
analyzer lives in `app.recovery.engine`. These handlers are thin.
"""

from __future__ import annotations

import logging

from fastapi import APIRouter, status

from app.core.auth import CurrentUserId
from app.core.supabase import get_supabase
from app.schemas.recovery import (
    RecoveryAnalyzeRequest,
    RecoveryAnalyzeResponse,
    RecoveryTodayResponse,
    WearableRollupsRequest,
    WearableRollupsResponse,
)
from app.services.recovery_service import (
    fetch_today_recovery,
    run_recovery_analysis,
    upsert_wearable_rollups,
)

logger = logging.getLogger(__name__)

router = APIRouter(tags=["recovery"])


@router.post(
    "/wearable/rollups",
    response_model=WearableRollupsResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Upload per-day HealthKit rollups for the authenticated user",
    responses={
        401: {"description": "Missing or invalid JWT"},
        422: {"description": "Empty rollup batch or out-of-range date"},
        500: {"description": "Persistence failure"},
    },
)
async def upload_rollups(
    body: WearableRollupsRequest,
    user_id: CurrentUserId,
) -> WearableRollupsResponse:
    """Mobile-side rollup ingest.

    Mobile rolls up per-minute HealthKit samples locally and POSTs only the
    per-day values. Backend never receives raw biometric streams.
    """
    logger.info("wearable rollups: user=%s source=%s n=%d",
                user_id, body.source, len(body.rollups))
    accepted = upsert_wearable_rollups(
        user_id=user_id,
        source=body.source,
        rollups=body.rollups,
        supabase=get_supabase(),
    )
    return WearableRollupsResponse(accepted=accepted, source=body.source)


@router.post(
    "/recovery/analyze",
    response_model=RecoveryAnalyzeResponse,
    status_code=status.HTTP_200_OK,
    summary="Run the deterministic recovery analyzer for a given day",
    responses={
        401: {"description": "Missing or invalid JWT"},
        500: {"description": "Engine or persistence failure"},
    },
)
async def trigger_recovery_analysis(
    body: RecoveryAnalyzeRequest,
    user_id: CurrentUserId,
) -> RecoveryAnalyzeResponse:
    """Run the recovery analyzer for `as_of` (defaults to today's user-local date).

    Reads `wearable_daily_metrics` for the user, computes the rolling 28-day
    baseline, runs `app.recovery.engine.analyze`, persists `recovery_summaries`,
    and returns the result. Idempotent on (user_id, as_of) via upsert.
    """
    summary = run_recovery_analysis(
        user_id=user_id,
        as_of=body.as_of,
        recent_state=body.recent_state,
        supabase=get_supabase(),
    )
    return RecoveryAnalyzeResponse(recovery_summary_id=summary.id, summary=summary)


@router.get(
    "/recovery/today",
    response_model=RecoveryTodayResponse,
    status_code=status.HTTP_200_OK,
    summary="Latest persisted recovery summary for the authenticated user",
    responses={
        401: {"description": "Missing or invalid JWT"},
    },
)
async def get_today_recovery(user_id: CurrentUserId) -> RecoveryTodayResponse:
    """Returns the most recent recovery_summaries row, or {summary: null} if none.

    Mobile uses this on the home tab to render today's recovery read without
    triggering a new analyzer run on every open.
    """
    summary = fetch_today_recovery(user_id=user_id, supabase=get_supabase())
    if summary is None:
        return RecoveryTodayResponse(summary=None, as_of=None)
    return RecoveryTodayResponse(summary=summary, as_of=summary.as_of)
