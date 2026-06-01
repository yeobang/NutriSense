"""HTTP-layer schemas for the workout session and cardio efficiency routes.

Engine-internal contract lives in `app/cardio/models.py`. These schemas wrap
the engine I/O for the API surface (adding metadata like persisted-row ids,
created_at, etc.) and define the workout ingest contract.
"""

from __future__ import annotations

from datetime import date, datetime
from typing import Optional

from pydantic import BaseModel, Field


# ---------------------------------------------------------------------------
# POST /v1/workouts/sessions
# ---------------------------------------------------------------------------


class WorkoutSessionCreate(BaseModel):
    """Input schema for ingesting one workout session.

    Required: workout_date, workout_type.
    All other fields are optional and match the workout_sessions table.
    """

    workout_date: date
    workout_type: str = Field(
        default="running",
        description="One of: running, cycling, swimming, strength, other.",
    )
    source: str = Field(
        default="manual",
        description="Data origin: apple_health, garmin, fit_file, manual.",
    )
    source_workout_id: Optional[str] = Field(
        None,
        description="Source system's unique ID for deduplication (e.g. HealthKit UUID).",
    )
    duration_seconds: Optional[int] = None
    distance_m: Optional[float] = None
    elevation_gain_m: float = 0.0
    avg_pace_sec_per_km: Optional[float] = None
    avg_power_w: Optional[float] = None
    avg_hr_bpm: Optional[float] = None
    max_hr_bpm: Optional[float] = None
    hr_first_half_avg: Optional[float] = None
    hr_second_half_avg: Optional[float] = None
    hr_drift_pct: Optional[float] = None
    hrr_60s_bpm: Optional[float] = None
    hrr_120s_bpm: Optional[float] = None
    zone_1_pct: float = 0.0
    zone_2_pct: float = 0.0
    zone_3_pct: float = 0.0
    zone_4_pct: float = 0.0
    zone_5_pct: float = 0.0
    temperature_c: Optional[float] = None
    humidity_pct: Optional[float] = None
    altitude_m: Optional[float] = None
    rpe_score: Optional[int] = Field(None, ge=1, le=10)
    training_phase: Optional[str] = Field(
        None,
        description="One of: base, build, peak, taper, recovery.",
    )
    is_maf_test: bool = False


class WorkoutSessionIngestRequest(BaseModel):
    """Batch ingest request — one or more sessions."""

    sessions: list[WorkoutSessionCreate] = Field(min_length=1, max_length=50)
    source: str = Field(
        default="manual",
        description="Data origin for the entire batch.",
    )


class WorkoutSessionResponse(BaseModel):
    """A single persisted workout_sessions row in API form."""

    id: str
    user_id: str
    source: str
    source_workout_id: Optional[str] = None
    workout_date: date
    workout_type: str
    duration_seconds: Optional[int] = None
    distance_m: Optional[float] = None
    elevation_gain_m: float = 0.0
    avg_pace_sec_per_km: Optional[float] = None
    avg_power_w: Optional[float] = None
    avg_hr_bpm: Optional[float] = None
    max_hr_bpm: Optional[float] = None
    hr_first_half_avg: Optional[float] = None
    hr_second_half_avg: Optional[float] = None
    hr_drift_pct: Optional[float] = None
    hrr_60s_bpm: Optional[float] = None
    hrr_120s_bpm: Optional[float] = None
    zone_1_pct: float = 0.0
    zone_2_pct: float = 0.0
    zone_3_pct: float = 0.0
    zone_4_pct: float = 0.0
    zone_5_pct: float = 0.0
    temperature_c: Optional[float] = None
    humidity_pct: Optional[float] = None
    altitude_m: Optional[float] = None
    temp_correction_factor: float = 1.0
    grade_adjusted_pace: Optional[float] = None
    hei_score: Optional[float] = None
    normalized_hei: Optional[float] = None
    aerobic_decoupling_pct: Optional[float] = None
    rpe_score: Optional[int] = None
    training_phase: Optional[str] = None
    is_reference_session: bool = False
    reference_group_id: Optional[str] = None
    is_maf_test: bool = False
    created_at: Optional[datetime] = None


class WorkoutSessionIngestResponse(BaseModel):
    """Response for batch session ingest."""

    accepted: int
    skipped: int
    errors: list[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# GET /v1/workouts/sessions
# ---------------------------------------------------------------------------


class WorkoutSessionListResponse(BaseModel):
    """Paginated list of recent workout sessions."""

    sessions: list[WorkoutSessionResponse] = Field(default_factory=list)
    total: int = 0
    days: int = Field(description="Requested history window in days.")


# ---------------------------------------------------------------------------
# POST /v1/workouts/import/fit
# ---------------------------------------------------------------------------


class FitImportResponse(BaseModel):
    """Response for FIT file import."""

    accepted: int
    skipped: int
    errors: list[str] = Field(default_factory=list)
    message: str = ""


# ---------------------------------------------------------------------------
# GET /v1/workouts/efficiency/trend
# ---------------------------------------------------------------------------


class WeeklyEfficiencySummaryResponse(BaseModel):
    """One week's efficiency snapshot in API form."""

    week_start_date: date
    reference_session_count: int = 0
    avg_hei: Optional[float] = None
    avg_normalized_hei: Optional[float] = None
    adaptation_velocity: Optional[float] = None
    adaptation_acceleration: Optional[float] = None
    adaptation_phase: str
    training_phase: Optional[str] = None
    avg_aerobic_decoupling: Optional[float] = None
    avg_hrr_60s: Optional[float] = None
    avg_hr_drift: Optional[float] = None
    lt1_hr_estimate: Optional[float] = None
    easy_pct: Optional[float] = None
    gray_pct: Optional[float] = None
    hard_pct: Optional[float] = None
    polarization_index: Optional[float] = None
    overreaching_score: int = 0
    overreaching_stage: Optional[str] = None
    active_signal_codes: list[str] = Field(default_factory=list)
    confidence: str
    confidence_reason: str


class EfficiencyTrendResponse(BaseModel):
    """Weekly efficiency snapshots for the requested date range."""

    weeks: list[WeeklyEfficiencySummaryResponse] = Field(default_factory=list)
    data_start_date: Optional[date] = Field(
        None,
        description="Date of the earliest session contributing to this trend.",
    )
    confidence: str = Field(
        default="insufficient",
        description=(
            "Overall confidence for the trend window: insufficient, low, medium, high. "
            "Reflects the weakest week in the window."
        ),
    )


# ---------------------------------------------------------------------------
# POST /v1/workouts/efficiency/compute
# ---------------------------------------------------------------------------


class EfficiencyComputeRequest(BaseModel):
    """Trigger a weekly snapshot recompute for the specified week."""

    week_start_date: Optional[date] = Field(
        None,
        description="Monday of the week to analyze. Defaults to the current week.",
    )


class EfficiencyComputeResponse(BaseModel):
    """Response from the efficiency recompute trigger."""

    week_start_date: date
    confidence: str
    adaptation_phase: str
    active_signal_codes: list[str] = Field(default_factory=list)
    rules_version: str = "cardio-1.0.0"


__all__ = [
    "WorkoutSessionCreate",
    "WorkoutSessionIngestRequest",
    "WorkoutSessionIngestResponse",
    "WorkoutSessionResponse",
    "WorkoutSessionListResponse",
    "FitImportResponse",
    "WeeklyEfficiencySummaryResponse",
    "EfficiencyTrendResponse",
    "EfficiencyComputeRequest",
    "EfficiencyComputeResponse",
]
