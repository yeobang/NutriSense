"""HTTP-layer schemas for the recovery + wearable routes.

Engine-internal contract lives in `app/recovery/models.py`. These schemas wrap
the engine I/O for the API surface (adding metadata like persisted-row ids,
created_at, etc.) and define the wearable rollup ingest contract.
"""

from __future__ import annotations

from datetime import date, datetime
from typing import Optional

from pydantic import BaseModel, Field

from app.recovery.models import (
    CautionSignal,
    RecentState,
    RecoveryAnalyzerOutput,
)


# ---------------------------------------------------------------------------
# POST /v1/wearable/rollups
# ---------------------------------------------------------------------------


class WorkoutsSummary(BaseModel):
    count: int = 0
    total_minutes: float = 0.0
    intensity_proxy: float = 0.0


class WearableDailyRollup(BaseModel):
    """One per-day rollup the mobile app POSTs to the backend.

    Mobile computes these locally from per-minute HealthKit samples; the
    backend persists ONLY the rollup. Per-minute data never leaves the device.
    """

    metric_date: date
    sleep_hours: Optional[float] = None
    # Sleep stage split (ROI #1, recovery-1.1.0). NULL when the source did
    # not record stage data (legacy Apple Watch / Garmin Connect "Asleep").
    deep_sleep_hours: Optional[float] = None
    rem_sleep_hours: Optional[float] = None
    core_sleep_hours: Optional[float] = None
    resting_hr_bpm: Optional[float] = None
    # Intra-day HR percentile distribution (ROI #2). Stored now so the
    # baseline matures; the evaluator that consumes them lands in a follow-up.
    hr_p10_bpm: Optional[float] = None
    hr_p50_bpm: Optional[float] = None
    hr_p90_bpm: Optional[float] = None
    hrv_sdnn_ms: Optional[float] = None
    respiration_rate: Optional[float] = None
    workouts_summary: WorkoutsSummary = Field(default_factory=WorkoutsSummary)
    training_load_7d: Optional[float] = None


class WearableRollupsRequest(BaseModel):
    source: str = Field("apple_health", description="Currently 'apple_health' only.")
    rollups: list[WearableDailyRollup] = Field(min_length=1, max_length=90)


class WearableRollupsResponse(BaseModel):
    accepted: int
    source: str


# ---------------------------------------------------------------------------
# POST /v1/recovery/analyze
# ---------------------------------------------------------------------------


class RecoveryAnalyzeRequest(BaseModel):
    """Trigger an analyzer run for `as_of` (defaults to today's user-local date).

    The backend reads `wearable_daily_metrics` for the user, computes baselines
    over the rolling 28-day window, optionally pulls today's `recent_state_logs`,
    runs the deterministic analyzer, and persists a `recovery_summaries` row.
    """

    as_of: Optional[date] = Field(
        None,
        description="ISO date for the day to analyze. Defaults to today (server-side resolved).",
    )
    recent_state: Optional[RecentState] = None


class RecoverySummary(BaseModel):
    """Persisted recovery_summaries row in API form."""

    id: str
    user_id: str
    as_of: date
    recovery_status: str
    uncertainty_level: str
    caution_signals: list[CautionSignal]
    suggested_focus_areas: list[str]
    subjective_state_alignment: str
    missing_data_warnings: list[str]
    rules_version: str
    created_at: datetime


class RecoveryAnalyzeResponse(BaseModel):
    """Response: persisted summary + raw analyzer output (same content)."""

    recovery_summary_id: str
    summary: RecoverySummary


# ---------------------------------------------------------------------------
# GET /v1/recovery/today
# ---------------------------------------------------------------------------


class RecoveryTodayResponse(BaseModel):
    """Latest recovery summary for the user. May be null if none exist yet."""

    summary: Optional[RecoverySummary] = None
    as_of: Optional[date] = None


# Convenience: re-export the engine output for callers that want the raw shape.
__all__ = [
    "WorkoutsSummary",
    "WearableDailyRollup",
    "WearableRollupsRequest",
    "WearableRollupsResponse",
    "RecoveryAnalyzeRequest",
    "RecoveryAnalyzeResponse",
    "RecoverySummary",
    "RecoveryTodayResponse",
    "RecoveryAnalyzerOutput",
]
