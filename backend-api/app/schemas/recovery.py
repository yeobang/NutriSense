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
    source: str = Field(
        "apple_health",
        description=(
            "Wearable data origin. Allowed: 'apple_health' (live HealthKit), "
            "'apple_health_export_xml' (one-shot rich-history import), "
            "'garmin' (direct Garmin Connect API, v1.5). DB CHECK constraint "
            "is the authoritative source-of-truth — see "
            "20260510000300_wearable_garmin_source.sql."
        ),
    )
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


class SignalSnapshot(BaseModel):
    """One key signal's today + baseline window, surfaced for the home tab.

    Mirrors the engine-internal MetricSnapshot but slimmed to what the mobile
    SignalCard actually renders: today + baseline_p50 (for the delta line) +
    n_days (so the UI can soften copy when the baseline is thin).
    """

    today: Optional[float] = None
    baseline_p50: Optional[float] = None
    baseline_p25: Optional[float] = None
    baseline_p75: Optional[float] = None
    recent_p50: Optional[float] = None
    n_days: int = 0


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
    suggested_evidence_topics: list[str] = Field(
        default_factory=list,
        description=(
            "Evidence-library topics the engine suggests retrieving for this "
            "summary. Mobile reads this to render the daily recovery card's "
            "근거 section. Empty for fresh / insufficient_data states."
        ),
    )
    # Per-signal observed + baseline snapshot. Mobile SignalCard reads from
    # here to render "수면 6h 30m · −42분" instead of falling back to
    # "동기화 후 표시". Pulled out of input_snapshot.metrics on the server
    # side so the mobile client never has to know the full engine shape.
    signal_snapshots: dict[str, SignalSnapshot] = Field(
        default_factory=dict,
        description=(
            "Map of key-signal name → {today, baseline_p50, ...} for the home "
            "tab. Keys come from KEY_SIGNALS in the engine: resting_hr_bpm, "
            "hrv_sdnn_ms, sleep_hours. Empty when the summary is insufficient_data."
        ),
    )
    rules_version: str
    created_at: datetime


class RecoveryAnalyzeResponse(BaseModel):
    """Response: persisted summary + raw analyzer output (same content)."""

    recovery_summary_id: str
    summary: RecoverySummary


# ---------------------------------------------------------------------------
# GET /v1/recovery/today
# ---------------------------------------------------------------------------


class EvidenceCardRef(BaseModel):
    """Trimmed evidence_cards row eagerly fetched for the daily recovery card.

    The full row carries author / review metadata not needed for rendering;
    this projection keeps the /v1/recovery/today payload small while giving
    the mobile UI everything it needs to render the 근거 section without a
    second round-trip. When mobile wants the full card it can fetch by id."""

    id: str
    topic: str
    claim: str
    evidence_level: str
    source_type: str
    supplement_note: Optional[str] = None
    related_metrics: list[str] = Field(default_factory=list)
    recommended_response: list[str] = Field(default_factory=list)


class StackInsight(BaseModel):
    """One row of "your stack overlaps with today's evidence" cross-reference.

    Fired when the recovery engine emits a supplement-relevant topic AND the
    user has a matching nutrient in their stack. The mobile UI renders these
    as a separate "내 스택 점검" section so the user sees the connection
    without having to dig into the AI assistant.

    Matching is intentionally conservative (keyword-based, KR + EN) — if a
    supplement isn't recognized we say nothing rather than fabricate a link.
    """

    topic: str = Field(description="Evidence topic that triggered the join, e.g. magnesium_and_sleep.")
    supplement_log_id: str
    supplement_name: str = Field(description="Display name from supplement_logs.name.")
    matched_nutrient_name: str = Field(description="Nutrient entry name that matched the topic keyword.")
    current_quantity: Optional[float] = None
    current_unit: Optional[str] = None
    evidence_card_id: Optional[str] = Field(
        None, description="Evidence card eagerly joined for this topic, if any reviewed content exists yet."
    )
    evidence_claim: Optional[str] = None


class RecoveryTodayResponse(BaseModel):
    """Latest recovery summary for the user. May be null if none exist yet."""

    summary: Optional[RecoverySummary] = None
    as_of: Optional[date] = None
    evidence_cards: list[EvidenceCardRef] = Field(
        default_factory=list,
        description=(
            "Reviewed evidence cards matching summary.suggested_evidence_topics. "
            "Empty when status is fresh / insufficient_data, when no topics "
            "have content in the live library, or when the summary itself is null."
        ),
    )
    stack_insights: list[StackInsight] = Field(
        default_factory=list,
        description=(
            "Cross-reference between the user's stack and today's caution topics. "
            "One row per (supplement-relevant topic × matching nutrient) intersection. "
            "Empty when the user has no stack, no supplement-relevant topics fired, "
            "or no keyword match — never fabricated."
        ),
    )


# ---------------------------------------------------------------------------
# GET /v1/wearable/connection-status
# ---------------------------------------------------------------------------


class WearableConnectionStatus(BaseModel):
    """Summary of the user's wearable data presence in the backend.

    `connected` is True when at least one rollup row exists. Mobile uses this
    to show the HealthKit sync indicator in Settings without having to parse
    the full recovery summary.
    """

    connected: bool = Field(
        description="True when at least one wearable rollup row exists for this user."
    )
    last_synced_at: Optional[str] = Field(
        None,
        description="ISO 8601 datetime of the most recently created rollup row. "
                    "Null when connected is False.",
    )
    rollup_count: int = Field(
        description="Total number of per-day rollup rows stored for this user."
    )
    earliest_date: Optional[str] = Field(
        None,
        description="ISO date of the oldest metric_date row. "
                    "Null when connected is False.",
    )


# ---------------------------------------------------------------------------
# GET /v1/recovery/history
# ---------------------------------------------------------------------------


class RecoveryHistoryResponse(BaseModel):
    """Ordered list of recovery summaries (newest-first) for the past N days."""

    summaries: list[RecoverySummary] = Field(default_factory=list)
    days: int = Field(description="Requested history window in days.")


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
    "RecoveryHistoryResponse",
    "RecoveryAnalyzerOutput",
    "WearableConnectionStatus",
]
