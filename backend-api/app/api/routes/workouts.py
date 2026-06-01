"""Workout sessions and cardio efficiency trend routes.

  POST /v1/workouts/sessions          — ingest one or more sessions
  GET  /v1/workouts/sessions          — list recent sessions (last 30 days)
  POST /v1/workouts/import/fit        — upload and parse a FIT file
  GET  /v1/workouts/efficiency/trend  — weekly efficiency snapshots (default 12 weeks)
  POST /v1/workouts/efficiency/compute — trigger weekly snapshot recompute

Business logic lives in `app.services.workout_service`. The deterministic
cardio analyzer lives in `app.cardio.engine`. These handlers are thin.
"""

from __future__ import annotations

import logging
from datetime import date, timedelta
from typing import Optional

from fastapi import APIRouter, Query, UploadFile, status

from app.core.auth import CurrentUserId
from app.core.supabase import get_supabase
from app.schemas.workout import (
    EfficiencyComputeRequest,
    EfficiencyComputeResponse,
    EfficiencyTrendResponse,
    FitImportResponse,
    WeeklyEfficiencySummaryResponse,
    WorkoutSessionIngestRequest,
    WorkoutSessionIngestResponse,
    WorkoutSessionListResponse,
    WorkoutSessionResponse,
)
from app.services.workout_service import (
    compute_weekly_snapshot,
    get_efficiency_trend,
    import_fit_file,
    ingest_sessions_batch,
)

logger = logging.getLogger(__name__)

router = APIRouter(tags=["workouts"])


@router.post(
    "/workouts/sessions",
    response_model=WorkoutSessionIngestResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Ingest one or more workout sessions for the authenticated user",
    responses={
        401: {"description": "Missing or invalid JWT"},
        422: {"description": "Validation failure on session fields"},
        500: {"description": "Persistence failure"},
    },
)
async def ingest_sessions(
    body: WorkoutSessionIngestRequest,
    user_id: CurrentUserId,
) -> WorkoutSessionIngestResponse:
    """Ingest a batch of workout sessions.

    Each session is validated, has HEI + reference-session metrics computed
    deterministically, and is upserted into workout_sessions. Duplicate sessions
    (same source + source_workout_id) are silently deduplicated via upsert.
    """
    logger.info(
        "ingest_sessions: user=%s source=%s n=%d",
        user_id, body.source, len(body.sessions),
    )
    raw_sessions = [s.model_dump() for s in body.sessions]
    result = ingest_sessions_batch(
        user_id=user_id,
        source=body.source,
        sessions=raw_sessions,
        supabase=get_supabase(),
    )
    return WorkoutSessionIngestResponse(**result)


@router.get(
    "/workouts/sessions",
    response_model=WorkoutSessionListResponse,
    status_code=status.HTTP_200_OK,
    summary="List recent workout sessions for the authenticated user",
    responses={
        401: {"description": "Missing or invalid JWT"},
    },
)
async def list_sessions(
    user_id: CurrentUserId,
    days: int = Query(default=30, ge=1, le=365, description="History window in days (1-365)."),
) -> WorkoutSessionListResponse:
    """Return the user's workout sessions from the past N days, newest first.

    Used by the mobile workout history screen and the efficiency detail screen
    to show individual session cards alongside the weekly trend chart.
    """
    sb = get_supabase()
    since = (date.today() - timedelta(days=days)).isoformat()

    try:
        resp = (
            sb.table("workout_sessions")
            .select("*")
            .eq("user_id", user_id)
            .gte("workout_date", since)
            .order("workout_date", desc=True)
            .execute()
        )
        rows = resp.data or []
    except Exception as exc:
        logger.error("list_sessions failed for user=%s: %s", user_id, exc)
        from app.core.errors import internal_error
        raise internal_error("Failed to fetch workout sessions")

    session_responses: list[WorkoutSessionResponse] = []
    for row in rows:
        try:
            if isinstance(row.get("workout_date"), str):
                row["workout_date"] = date.fromisoformat(row["workout_date"])
            session_responses.append(WorkoutSessionResponse(**{
                k: v for k, v in row.items()
                if k in WorkoutSessionResponse.model_fields
            }))
        except Exception as exc:
            logger.warning("list_sessions: skipping malformed row id=%s: %s", row.get("id"), exc)

    return WorkoutSessionListResponse(
        sessions=session_responses,
        total=len(session_responses),
        days=days,
    )


@router.post(
    "/workouts/import/fit",
    response_model=FitImportResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Upload and parse a Garmin FIT file for the authenticated user",
    responses={
        400: {"description": "FIT file could not be parsed"},
        401: {"description": "Missing or invalid JWT"},
        500: {"description": "Parse or persistence failure"},
    },
)
async def upload_fit_file(
    user_id: CurrentUserId,
    file: UploadFile,
) -> FitImportResponse:
    """Parse a Garmin .fit file and ingest the contained workout session(s).

    The FIT parser extracts pace, HR, elevation, lap splits, and HR drift,
    then runs compute_session_metrics to derive HEI scores before upserting.
    Returns counts of accepted, skipped, and any per-session errors.
    """
    logger.info("upload_fit_file: user=%s filename=%s", user_id, file.filename)

    fit_bytes = await file.read()
    if not fit_bytes:
        from app.core.errors import unprocessable
        raise unprocessable("EMPTY_FILE", "Uploaded FIT file is empty")

    result = import_fit_file(
        user_id=user_id,
        fit_data=fit_bytes,
        supabase=get_supabase(),
    )
    message = (
        f"Parsed {result['accepted'] + result['skipped']} session(s): "
        f"{result['accepted']} accepted, {result['skipped']} skipped."
    )
    return FitImportResponse(
        accepted=result["accepted"],
        skipped=result["skipped"],
        errors=result["errors"],
        message=message,
    )


@router.get(
    "/workouts/efficiency/trend",
    response_model=EfficiencyTrendResponse,
    status_code=status.HTTP_200_OK,
    summary="Weekly efficiency snapshots for the past N weeks",
    responses={
        401: {"description": "Missing or invalid JWT"},
    },
)
async def get_efficiency_trend_route(
    user_id: CurrentUserId,
    weeks: int = Query(
        default=12,
        ge=1,
        le=52,
        description="Number of recent weeks to return (1-52). Default 12.",
    ),
) -> EfficiencyTrendResponse:
    """Return weekly efficiency_snapshots rows, newest first.

    Each row represents one week of training: average HEI, adaptation phase,
    polarization index, overreaching score, and confidence level. The mobile
    efficiency trend chart reads directly from this endpoint.
    """
    rows = get_efficiency_trend(user_id=user_id, weeks=weeks, supabase=get_supabase())

    week_summaries: list[WeeklyEfficiencySummaryResponse] = []
    for row in rows:
        try:
            if isinstance(row.get("week_start_date"), str):
                row["week_start_date"] = date.fromisoformat(row["week_start_date"])
            active_codes = row.get("active_signal_codes") or []
            if isinstance(active_codes, str):
                import json
                active_codes = json.loads(active_codes)
            week_summaries.append(WeeklyEfficiencySummaryResponse(
                week_start_date=row["week_start_date"],
                reference_session_count=row.get("reference_session_count") or 0,
                avg_hei=row.get("avg_hei"),
                avg_normalized_hei=row.get("avg_normalized_hei"),
                adaptation_velocity=row.get("adaptation_velocity"),
                adaptation_acceleration=row.get("adaptation_acceleration"),
                adaptation_phase=row.get("adaptation_phase") or "insufficient_data",
                training_phase=row.get("training_phase"),
                avg_aerobic_decoupling=row.get("avg_aerobic_decoupling"),
                avg_hrr_60s=row.get("avg_hrr_60s"),
                avg_hr_drift=row.get("avg_hr_drift"),
                lt1_hr_estimate=row.get("lt1_hr_estimate"),
                easy_pct=row.get("easy_pct"),
                gray_pct=row.get("gray_pct"),
                hard_pct=row.get("hard_pct"),
                polarization_index=row.get("polarization_index"),
                overreaching_score=row.get("overreaching_score") or 0,
                overreaching_stage=row.get("overreaching_stage"),
                active_signal_codes=active_codes,
                confidence=row.get("confidence") or "insufficient",
                confidence_reason=row.get("confidence_reason") or "",
            ))
        except Exception as exc:
            logger.warning(
                "get_efficiency_trend_route: skipping malformed row week=%s: %s",
                row.get("week_start_date"), exc,
            )

    # Overall confidence = weakest week.
    _CONF_RANK = {"insufficient": 0, "low": 1, "medium": 2, "high": 3}
    overall_confidence = "insufficient"
    if week_summaries:
        overall_confidence = min(
            (w.confidence for w in week_summaries),
            key=lambda c: _CONF_RANK.get(c, 0),
        )

    data_start_date: Optional[date] = (
        week_summaries[-1].week_start_date if week_summaries else None
    )

    return EfficiencyTrendResponse(
        weeks=week_summaries,
        data_start_date=data_start_date,
        confidence=overall_confidence,
    )


@router.post(
    "/workouts/efficiency/compute",
    response_model=EfficiencyComputeResponse,
    status_code=status.HTTP_200_OK,
    summary="Trigger a weekly efficiency snapshot recompute",
    responses={
        401: {"description": "Missing or invalid JWT"},
        500: {"description": "Computation or persistence failure"},
    },
)
async def trigger_efficiency_compute(
    body: EfficiencyComputeRequest,
    user_id: CurrentUserId,
) -> EfficiencyComputeResponse:
    """Recompute the efficiency snapshot for the specified week (defaults to current week).

    Reads all workout_sessions for the target week, fetches the prior 8 weeks of
    snapshots for velocity/acceleration context, runs the cardio engine, and
    upserts the result into efficiency_snapshots. Idempotent on (user_id, week_start_date).
    """
    # Default to the current week's Monday.
    target_week = body.week_start_date
    if target_week is None:
        today = date.today()
        target_week = today - timedelta(days=today.weekday())

    logger.info("trigger_efficiency_compute: user=%s week=%s", user_id, target_week)

    summary = compute_weekly_snapshot(
        user_id=user_id,
        week_start_date=target_week,
        supabase=get_supabase(),
    )

    return EfficiencyComputeResponse(
        week_start_date=target_week,
        confidence=summary.confidence,
        adaptation_phase=summary.adaptation_phase,
        active_signal_codes=summary.active_signal_codes,
    )
