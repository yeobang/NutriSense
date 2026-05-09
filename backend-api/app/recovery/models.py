"""Pydantic shapes for the recovery analyzer.

Mirrors the input/output contract in docs/product/wearable-recovery-spec.md.
The shapes here are the *engine* contract, not the HTTP API contract — the
HTTP layer wraps these in its own request / response models that share field
names but add metadata (user_id, as_of, etc.).
"""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field


# ---------------------------------------------------------------------------
# Input shape
# ---------------------------------------------------------------------------


class MetricSnapshot(BaseModel):
    """Today's value for a signal + the user's own baseline for it."""

    today: Optional[float] = Field(
        None,
        description="Today's value. None means the signal is missing for the day.",
    )
    baseline_p50: Optional[float] = Field(
        None,
        description="Median of the rolling baseline window for this user. "
        "None when there are too few prior days.",
    )
    baseline_p25: Optional[float] = Field(None)
    baseline_p75: Optional[float] = Field(None)
    baseline_iqr: Optional[list[float]] = Field(
        None,
        description="[p25, p75] interquartile range — convenience field. "
        "If supplied, takes precedence over the explicit p25/p75 fields.",
    )
    n_days: int = Field(
        0,
        description="Number of distinct days that contributed to the baseline.",
    )
    recent_p50: Optional[float] = Field(
        None,
        description=(
            "Median over the *recent* sub-window (last 7 days excluding today). "
            "Used by the trend evaluator to detect a sustained drift away from "
            "the longer baseline_p50 — distinct from a one-day excursion."
        ),
    )
    recent_n_days: int = Field(
        0,
        description="Number of days that contributed to recent_p50.",
    )


class RecentState(BaseModel):
    """User-reported subjective state for the day. All optional, default False."""

    fatigue: bool = False
    poor_sleep: bool = False
    stress: bool = False
    soreness: bool = False
    low_appetite: bool = False


class RecoveryAnalyzerInput(BaseModel):
    """Engine input — what the Recovery Analysis Agent consumes.

    Shape mirrors `wearable-recovery-spec.md` "Recovery analyzer contract → Input".
    """

    user_id: str
    as_of: str = Field(description="ISO8601 date (YYYY-MM-DD).")
    metrics: dict[str, MetricSnapshot] = Field(
        description=(
            "Keyed by signal: resting_hr_bpm | hrv_sdnn_ms | sleep_hours | "
            "training_load_7d | respiration_rate (optional)."
        ),
    )
    recent_state: RecentState = Field(default_factory=RecentState)
    missing_signals: list[str] = Field(
        default_factory=list,
        description=(
            "Signal codes the Wearable Data Agent flagged as unavailable / "
            "permission-denied / insufficient-history."
        ),
    )


# ---------------------------------------------------------------------------
# Output shape
# ---------------------------------------------------------------------------


RecoveryStatus = Literal["strained", "balanced", "fresh", "insufficient_data"]
UncertaintyLevel = Literal["low", "medium", "high"]
SubjectiveAlignment = Literal["consistent", "divergent", "neutral"]
SignalSeverity = Literal["info", "caution"]


class CautionSignal(BaseModel):
    code: str = Field(description="From the caution-signal vocabulary in wearable-recovery-spec.md.")
    delta_pct: Optional[float] = None
    delta_hours: Optional[float] = None
    severity: SignalSeverity = "caution"


EvidenceTopic = str  # snake_case identifier — see evidence_cards.topic


class RecoveryAnalyzerOutput(BaseModel):
    """Engine output — what the Recovery Analysis Agent emits.

    Stored verbatim in `recovery_summaries.input_snapshot` is the *input*; this
    output shape is what populates `recovery_status`, `caution_signals`, etc.
    columns on the same table.
    """

    recovery_status: RecoveryStatus
    uncertainty_level: UncertaintyLevel = "medium"
    caution_signals: list[CautionSignal] = Field(default_factory=list)
    suggested_focus_areas: list[str] = Field(default_factory=list)
    subjective_state_alignment: SubjectiveAlignment = "neutral"
    missing_data_warnings: list[str] = Field(default_factory=list)
    suggested_evidence_topics: list[EvidenceTopic] = Field(
        default_factory=list,
        description=(
            "Ordered list of evidence_cards.topic codes (e.g. 'low_hrv', "
            "'magnesium_and_sleep') derived deterministically from "
            "caution_signals. Empty when status is fresh / insufficient_data. "
            "Mobile reads this to surface reviewed cards on the daily recovery "
            "screen without an AI round-trip."
        ),
    )
    rules_version: str = "recovery-1.0.0"
