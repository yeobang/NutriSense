"""Workout service — session ingest + cardio efficiency analyzer orchestration.

Owns the persistence side of the workout / cardio efficiency stream:
  - upsert per-session workout data into workout_sessions
  - batch ingest from multiple sources
  - compute weekly efficiency snapshots
  - query efficiency trend history
  - import FIT files via the FIT parser

Engine itself lives in `app.cardio.engine` and is pure-Python, deterministic,
no IO. This module is the IO + orchestration layer.
"""

from __future__ import annotations

import logging
from datetime import date, datetime, timedelta
from typing import Optional

from supabase import Client

from app.cardio.engine import analyze_week, compute_lt1_estimate, compute_session_metrics
from app.cardio.models import (
    WeeklyEfficiencyInput,
    WeeklyEfficiencySummary,
    WorkoutSession,
)
from app.core.errors import internal_error

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Single session ingest
# ---------------------------------------------------------------------------


def compute_and_store_session(
    *,
    user_id: str,
    session_data: dict,
    supabase: Client,
) -> dict:
    """Validate, compute metrics for, and upsert a single workout session.

    Args:
        user_id: Authenticated user's UUID.
        session_data: Raw session dict matching workout_sessions schema fields.
        supabase: Supabase service_role client.

    Returns:
        The stored row dict from workout_sessions.
    """
    # Inject user_id — always comes from auth, never from the request body.
    session_data = {**session_data, "user_id": user_id, "source": session_data.get("source", "manual")}

    # Validate and compute derived fields through the engine.
    session = WorkoutSession(**session_data)
    computed = compute_session_metrics(session)

    payload = _session_to_payload(computed)

    try:
        if payload.get("source_workout_id"):
            resp = (
                supabase.table("workout_sessions")
                .upsert(payload, on_conflict="user_id,source,source_workout_id")
                .execute()
            )
        else:
            resp = (
                supabase.table("workout_sessions")
                .insert(payload)
                .execute()
            )
    except Exception as exc:
        logger.error("compute_and_store_session failed for user=%s: %s", user_id, exc)
        raise internal_error("Failed to persist workout session")

    rows = resp.data or [payload]
    return rows[0]


# ---------------------------------------------------------------------------
# Batch ingest
# ---------------------------------------------------------------------------


def ingest_sessions_batch(
    *,
    user_id: str,
    source: str,
    sessions: list[dict],
    supabase: Client,
) -> dict:
    """Batch upsert multiple workout sessions.

    Args:
        user_id: Authenticated user's UUID.
        source: Data source identifier (e.g. 'apple_health', 'fit_file').
        sessions: List of session dicts matching workout_sessions schema fields.
        supabase: Supabase service_role client.

    Returns:
        {"accepted": N, "skipped": M, "errors": [...]}
    """
    accepted = 0
    skipped = 0
    errors: list[str] = []

    for i, raw in enumerate(sessions):
        try:
            session_data = {**raw, "user_id": user_id, "source": source}
            session = WorkoutSession(**session_data)
            computed = compute_session_metrics(session)
            payload = _session_to_payload(computed)

            if payload.get("source_workout_id"):
                supabase.table("workout_sessions").upsert(
                    payload, on_conflict="user_id,source,source_workout_id"
                ).execute()
            else:
                supabase.table("workout_sessions").insert(payload).execute()

            accepted += 1

        except Exception as exc:
            logger.warning(
                "ingest_sessions_batch: skipping session %d for user=%s: %s",
                i, user_id, exc,
            )
            errors.append(f"session[{i}]: {exc}")
            skipped += 1

    logger.info(
        "ingest_sessions_batch: user=%s source=%s accepted=%d skipped=%d",
        user_id, source, accepted, skipped,
    )
    return {"accepted": accepted, "skipped": skipped, "errors": errors}


# ---------------------------------------------------------------------------
# Weekly snapshot computation
# ---------------------------------------------------------------------------


def compute_weekly_snapshot(
    *,
    user_id: str,
    week_start_date: date,
    supabase: Client,
) -> WeeklyEfficiencySummary:
    """Fetch sessions for a week, compute efficiency metrics, and upsert the snapshot.

    Args:
        user_id: Authenticated user's UUID.
        week_start_date: Monday date of the week to analyze.
        supabase: Supabase service_role client.

    Returns:
        WeeklyEfficiencySummary for the requested week.
    """
    week_end = week_start_date + timedelta(days=6)

    # -- Fetch this week's sessions -------------------------------------------
    try:
        sessions_resp = (
            supabase.table("workout_sessions")
            .select("*")
            .eq("user_id", user_id)
            .gte("workout_date", week_start_date.isoformat())
            .lte("workout_date", week_end.isoformat())
            .execute()
        )
        session_rows = sessions_resp.data or []
    except Exception as exc:
        logger.error("compute_weekly_snapshot sessions query failed user=%s: %s", user_id, exc)
        raise internal_error("Failed to fetch workout sessions")

    # -- Fetch prior 8 weeks of efficiency snapshots --------------------------
    prior_start = week_start_date - timedelta(weeks=8)
    try:
        prior_resp = (
            supabase.table("efficiency_snapshots")
            .select("*")
            .eq("user_id", user_id)
            .gte("week_start_date", prior_start.isoformat())
            .lt("week_start_date", week_start_date.isoformat())
            .order("week_start_date", desc=True)
            .execute()
        )
        prior_rows = prior_resp.data or []
    except Exception as exc:
        logger.error("compute_weekly_snapshot prior snapshots query failed user=%s: %s", user_id, exc)
        raise internal_error("Failed to fetch prior efficiency snapshots")

    # -- Build engine input ---------------------------------------------------
    sessions = [_row_to_session(row, user_id) for row in session_rows]
    prior_weeks = [_row_to_summary(row) for row in prior_rows]

    # -- Fetch all sessions for LT1 estimation --------------------------------
    try:
        all_sessions_resp = (
            supabase.table("workout_sessions")
            .select("avg_hr_bpm, avg_pace_sec_per_km")
            .eq("user_id", user_id)
            .lte("workout_date", week_end.isoformat())
            .execute()
        )
        all_session_rows = all_sessions_resp.data or []
    except Exception as exc:
        logger.warning("LT1 sessions query failed user=%s: %s", user_id, exc)
        all_session_rows = []

    all_sessions_for_lt1 = [_row_to_session(r, user_id) for r in all_session_rows]

    inp = WeeklyEfficiencyInput(
        user_id=user_id,
        week_start_date=week_start_date,
        sessions=sessions,
        prior_weeks=prior_weeks,
    )

    summary = analyze_week(inp)

    # Compute LT1 separately with full history.
    lt1 = compute_lt1_estimate(all_sessions_for_lt1)

    # -- Upsert efficiency_snapshots ------------------------------------------
    snapshot_payload = _summary_to_payload(summary, user_id, lt1)
    try:
        supabase.table("efficiency_snapshots").upsert(
            snapshot_payload, on_conflict="user_id,week_start_date"
        ).execute()
    except Exception as exc:
        logger.error("compute_weekly_snapshot upsert failed user=%s: %s", user_id, exc)
        raise internal_error("Failed to persist efficiency snapshot")

    # Return with LT1 attached.
    return WeeklyEfficiencySummary(**{**summary.model_dump(), "lt1_hr_estimate": lt1})


# ---------------------------------------------------------------------------
# Efficiency trend
# ---------------------------------------------------------------------------


def get_efficiency_trend(
    *,
    user_id: str,
    weeks: int,
    supabase: Client,
) -> list[dict]:
    """Fetch the last N weeks of efficiency snapshots, newest first.

    Args:
        user_id: Authenticated user's UUID.
        weeks: Number of weeks of history to return.
        supabase: Supabase service_role client.

    Returns:
        List of efficiency_snapshots row dicts, sorted newest first.
    """
    since = (date.today() - timedelta(weeks=weeks)).isoformat()
    try:
        resp = (
            supabase.table("efficiency_snapshots")
            .select("*")
            .eq("user_id", user_id)
            .gte("week_start_date", since)
            .order("week_start_date", desc=True)
            .execute()
        )
    except Exception as exc:
        logger.error("get_efficiency_trend failed for user=%s: %s", user_id, exc)
        raise internal_error("Failed to fetch efficiency trend")

    return resp.data or []


# ---------------------------------------------------------------------------
# FIT file import
# ---------------------------------------------------------------------------


def import_fit_file(
    *,
    user_id: str,
    fit_data: bytes,
    supabase: Client,
) -> dict:
    """Parse a FIT file and batch-ingest the resulting sessions.

    Args:
        user_id: Authenticated user's UUID.
        fit_data: Raw .fit file bytes.
        supabase: Supabase service_role client.

    Returns:
        ingest_sessions_batch result dict: {"accepted": N, "skipped": M, "errors": [...]}
    """
    from app.cardio.fit_parser import parse_fit_file

    try:
        parsed_sessions = parse_fit_file(fit_data)
    except ImportError as exc:
        logger.error("FIT parser dependency missing: %s", exc)
        raise internal_error("FIT file parsing dependency not available") from exc
    except ValueError as exc:
        logger.warning("FIT file parse error for user=%s: %s", user_id, exc)
        raise internal_error(f"Failed to parse FIT file: {exc}") from exc

    return ingest_sessions_batch(
        user_id=user_id,
        source="fit_file",
        sessions=parsed_sessions,
        supabase=supabase,
    )


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------


def _session_to_payload(session: WorkoutSession) -> dict:
    """Serialize a WorkoutSession to a workout_sessions table payload."""
    data = session.model_dump()
    # Convert date to ISO string.
    if isinstance(data.get("workout_date"), date):
        data["workout_date"] = data["workout_date"].isoformat()
    # Drop None id (Postgres generates it).
    if data.get("id") is None:
        data.pop("id", None)
    # Add updated_at timestamp.
    data["updated_at"] = datetime.utcnow().isoformat()
    return data


def _row_to_session(row: dict, user_id: str) -> WorkoutSession:
    """Coerce a workout_sessions DB row to a WorkoutSession model."""
    row = {**row, "user_id": user_id}
    # Convert date string to date object for Pydantic.
    if isinstance(row.get("workout_date"), str):
        row["workout_date"] = date.fromisoformat(row["workout_date"])
    return WorkoutSession(**{
        k: v for k, v in row.items()
        if k in WorkoutSession.model_fields
    })


def _row_to_summary(row: dict) -> WeeklyEfficiencySummary:
    """Coerce an efficiency_snapshots DB row to a WeeklyEfficiencySummary model."""
    if isinstance(row.get("week_start_date"), str):
        row["week_start_date"] = date.fromisoformat(row["week_start_date"])

    active_codes = row.get("active_signal_codes") or []
    if isinstance(active_codes, str):
        import json
        active_codes = json.loads(active_codes)

    return WeeklyEfficiencySummary(
        week_start_date=row["week_start_date"],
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
    )


def _summary_to_payload(
    summary: WeeklyEfficiencySummary,
    user_id: str,
    lt1: Optional[float],
) -> dict:
    """Serialize a WeeklyEfficiencySummary to an efficiency_snapshots table payload."""
    data = summary.model_dump()
    if isinstance(data.get("week_start_date"), date):
        data["week_start_date"] = data["week_start_date"].isoformat()
    data["user_id"] = user_id
    data["lt1_hr_estimate"] = lt1
    data["reference_session_count"] = len([
        1 for _ in range(data.get("overreaching_score") or 0)
    ])
    data["computed_at"] = datetime.utcnow().isoformat()
    # active_signal_codes must be JSON-serializable list.
    data["active_signal_codes"] = summary.active_signal_codes
    return data
