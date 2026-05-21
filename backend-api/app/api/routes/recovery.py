"""Routes for the recovery / wearable stream.

  POST /v1/wearable/rollups   — mobile uploads per-day HealthKit rollups
  POST /v1/recovery/analyze   — run the deterministic recovery analyzer for a day
  GET  /v1/recovery/today     — latest persisted recovery summary

Business logic lives in `app.services.recovery_service`. The deterministic
analyzer lives in `app.recovery.engine`. These handlers are thin.
"""

from __future__ import annotations

import logging

from fastapi import APIRouter, Query, status

from app.core.auth import CurrentUserId
from app.core.supabase import get_supabase

from app.schemas.recovery import (
    EvidenceCardRef,
    RecoveryAnalyzeRequest,
    RecoveryAnalyzeResponse,
    RecoveryHistoryResponse,
    RecoveryTodayResponse,
    WearableConnectionStatus,
    WearableRollupsRequest,
    WearableRollupsResponse,
)
from app.services.recovery_service import (
    fetch_evidence_for_summary,
    fetch_recovery_history,
    fetch_today_recovery,
    fetch_wearable_connection_status,
    find_stack_insights_for_summary,
    run_recovery_analysis,
    upsert_wearable_rollups,
)

logger = logging.getLogger(__name__)

router = APIRouter(tags=["recovery"])


@router.get(
    "/wearable/connection-status",
    response_model=WearableConnectionStatus,
    status_code=status.HTTP_200_OK,
    summary="Wearable data presence summary for the authenticated user",
    responses={
        401: {"description": "Missing or invalid JWT"},
    },
)
async def get_wearable_connection_status(user_id: CurrentUserId) -> WearableConnectionStatus:
    """Return whether the backend has any wearable rollup rows for this user.

    Mobile uses this to render the HealthKit connection indicator in Settings
    (connected · last synced N days ago) without fetching the full recovery
    summary.
    """
    status_dict = fetch_wearable_connection_status(
        user_id=user_id, supabase=get_supabase()
    )
    return WearableConnectionStatus(**status_dict)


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
    triggering a new analyzer run on every open. The response also eagerly
    resolves `summary.suggested_evidence_topics` to reviewed evidence cards so
    the daily card can render the 근거 section in one round-trip.
    """
    sb = get_supabase()
    summary = fetch_today_recovery(user_id=user_id, supabase=sb)
    if summary is None:
        return RecoveryTodayResponse(
            summary=None, as_of=None, evidence_cards=[], stack_insights=[]
        )
    cards_raw = fetch_evidence_for_summary(summary=summary, supabase=sb)
    cards = [
        EvidenceCardRef(
            id=str(c["id"]),
            topic=c.get("topic", ""),
            claim=c.get("claim", ""),
            evidence_level=c.get("evidence_level", "low"),
            source_type=c.get("source_type", "internal_curation"),
            supplement_note=c.get("supplement_note"),
            related_metrics=c.get("related_metrics") or [],
            recommended_response=c.get("recommended_response") or [],
        )
        for c in cards_raw
    ]
    stack_insights = find_stack_insights_for_summary(
        user_id=user_id,
        summary=summary,
        evidence_cards=cards_raw,
        supabase=sb,
    )
    return RecoveryTodayResponse(
        summary=summary,
        as_of=summary.as_of,
        evidence_cards=cards,
        stack_insights=stack_insights,
    )


@router.get(
    "/recovery/history",
    response_model=RecoveryHistoryResponse,
    status_code=status.HTTP_200_OK,
    summary="Recovery summary history for the past N days (newest-first)",
    responses={
        401: {"description": "Missing or invalid JWT"},
    },
)
async def get_recovery_history(
    user_id: CurrentUserId,
    days: int = Query(default=14, ge=1, le=90, description="History window in days (1-90)."),
) -> RecoveryHistoryResponse:
    """Returns one recovery_summaries row per calendar day for the last `days` days.

    Duplicate analyze runs on the same day are deduplicated server-side
    (latest created_at wins). Use this to power the Health history chart.
    """
    summaries = fetch_recovery_history(
        user_id=user_id, days=days, supabase=get_supabase()
    )
    return RecoveryHistoryResponse(summaries=summaries, days=days)
