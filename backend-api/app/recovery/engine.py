"""Deterministic recovery analyzer — rules-based wearable baseline comparison.

Spec: `docs/product/wearable-recovery-spec.md`. This module implements the
Recovery Analysis Agent (`.claude/agents/recovery-analysis-agent.md`).

Hard rules:
    - No LLM calls. Pure Python comparisons.
    - Same input + same `RULES_VERSION` -> identical output (test pinned).
    - Per-user baseline is the reference, not population norms.
    - <7 days of history for a key signal => `recovery_status = insufficient_data`.
    - `info` and `caution` severity only — no "danger" tier.
    - No supplement-side suggestions; only lifestyle focus areas.
"""

from __future__ import annotations

from app.recovery.models import (
    CautionSignal,
    MetricSnapshot,
    RecentState,
    RecoveryAnalyzerInput,
    RecoveryAnalyzerOutput,
)

RULES_VERSION = "recovery-1.2.0"

# Minimum baseline history needed to score a signal. Below this we report
# `insufficient_data` for the run rather than fabricate a reading.
MIN_BASELINE_DAYS = 7

# Caution-signal thresholds — single source of truth. Match
# `wearable-recovery-spec.md` "Caution-signal vocabulary".
RHR_ELEVATED_PCT = 0.05         # +5% over baseline_p75
RHR_HIGHLY_ELEVATED_PCT = 0.12  # +12% over baseline_p75
HRV_DECREASED_PCT = -0.15       # -15% under baseline_p25
HRV_HIGHLY_DECREASED_PCT = -0.30
SLEEP_DEFICIT_HOURS = -1.0      # -1.0h under baseline_p25
SLEEP_SEVERE_DEFICIT_HOURS = -2.0
# Stage thresholds (ROI #1). Deep sleep is the strongest single recovery
# stage signal; REM is secondary. Both compare against the user's own P25 to
# stay personalised — population norms are misleading for athletes.
DEEP_SLEEP_DEFICIT_HOURS = -0.4   # -24min under personal P25
DEEP_SLEEP_SEVERE_DEFICIT_HOURS = -0.8
REM_SLEEP_DEFICIT_HOURS = -0.5
TRAINING_LOAD_SPIKE_PCT = 0.30  # +30% over baseline_p75
TRAINING_LOAD_SURGE_PCT = 0.60
RESPIRATION_ELEVATED_PCT = 0.15

# Trend thresholds — last 7 days (excluding today) vs the 28-day baseline_p50.
# A downtrend means the user has been *sustaining* a worse value, not just
# spiking today. Distinct from the single-day comparison codes above.
HRV_DOWNTREND_PCT = -0.10        # 7d median ≥ 10% below 28d baseline median
HRV_STRONG_DOWNTREND_PCT = -0.20
RHR_UPTREND_PCT = 0.05           # 7d median ≥ 5% above 28d baseline median
RHR_STRONG_UPTREND_PCT = 0.10
MIN_RECENT_DAYS = 4              # need at least 4 of the last 7 days to score

# Status thresholds — count of `caution`-severity signals that flips the
# overall status. Tuned conservatively: even one caution signal moves us off
# `fresh`; two caution signals moves us to `strained`.
STRAINED_CAUTION_COUNT = 2

# Progressive-enhancement signal roles (see docs/product/recovery-dashboard-design.md).
# CORE: both required for a reading — recovery interpretation is not trustworthy
#   without resting HR *and* HRV. Missing either → insufficient_data.
# ENHANCING: improve accuracy and unlock dedicated signals when present, but
#   never block a reading. Each missing enhancing signal is surfaced in
#   `missing_data_warnings` so the client can offer an enrichment nudge
#   ("turn this on for a better read") instead of erroring.
CORE_SIGNALS = ("resting_hr_bpm", "hrv_sdnn_ms")
ENHANCING_SIGNALS = ("sleep_hours", "training_load_7d", "respiration_rate")


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _resolve_iqr(snap: MetricSnapshot) -> tuple[float | None, float | None]:
    """Return (p25, p75) honoring the `baseline_iqr` shorthand."""
    if snap.baseline_iqr and len(snap.baseline_iqr) == 2:
        return snap.baseline_iqr[0], snap.baseline_iqr[1]
    return snap.baseline_p25, snap.baseline_p75


def _signal_ready(snap: MetricSnapshot | None) -> bool:
    """True when the signal has both today's value and a usable baseline."""
    if snap is None or snap.today is None:
        return False
    if snap.n_days < MIN_BASELINE_DAYS:
        return False
    p25, p75 = _resolve_iqr(snap)
    if p25 is None and p75 is None and snap.baseline_p50 is None:
        return False
    return True


def _pct_delta(today: float, baseline: float) -> float:
    """Signed percentage delta. Guards divide-by-zero."""
    if baseline == 0:
        return 0.0
    return (today - baseline) / baseline


# ---------------------------------------------------------------------------
# Per-signal evaluation
# ---------------------------------------------------------------------------


def _eval_resting_hr(snap: MetricSnapshot | None) -> list[CautionSignal]:
    if not _signal_ready(snap):
        return []
    assert snap is not None and snap.today is not None
    _, p75 = _resolve_iqr(snap)
    ref = p75 if p75 is not None else snap.baseline_p50
    if ref is None:
        return []
    delta = _pct_delta(snap.today, ref)
    if delta >= RHR_HIGHLY_ELEVATED_PCT:
        return [CautionSignal(code="RHR_HIGHLY_ELEVATED", delta_pct=round(delta * 100, 1), severity="caution")]
    if delta >= RHR_ELEVATED_PCT:
        return [CautionSignal(code="RHR_ELEVATED", delta_pct=round(delta * 100, 1), severity="caution")]
    return []


def _eval_hrv(snap: MetricSnapshot | None) -> list[CautionSignal]:
    if not _signal_ready(snap):
        return []
    assert snap is not None and snap.today is not None
    p25, _ = _resolve_iqr(snap)
    ref = p25 if p25 is not None else snap.baseline_p50
    if ref is None:
        return []
    delta = _pct_delta(snap.today, ref)
    if delta <= HRV_HIGHLY_DECREASED_PCT:
        return [CautionSignal(code="HRV_HIGHLY_DECREASED", delta_pct=round(delta * 100, 1), severity="caution")]
    if delta <= HRV_DECREASED_PCT:
        return [CautionSignal(code="HRV_DECREASED", delta_pct=round(delta * 100, 1), severity="caution")]
    return []


def _eval_sleep(snap: MetricSnapshot | None) -> list[CautionSignal]:
    if not _signal_ready(snap):
        return []
    assert snap is not None and snap.today is not None
    p25, _ = _resolve_iqr(snap)
    ref = p25 if p25 is not None else snap.baseline_p50
    if ref is None:
        return []
    delta_hours = snap.today - ref
    if delta_hours <= SLEEP_SEVERE_DEFICIT_HOURS:
        return [CautionSignal(code="SLEEP_SEVERE_DEFICIT", delta_hours=round(delta_hours, 1), severity="caution")]
    if delta_hours <= SLEEP_DEFICIT_HOURS:
        return [CautionSignal(code="SLEEP_DEFICIT", delta_hours=round(delta_hours, 1), severity="caution")]
    return []


def _eval_training_load(snap: MetricSnapshot | None) -> list[CautionSignal]:
    if not _signal_ready(snap):
        return []
    assert snap is not None and snap.today is not None
    _, p75 = _resolve_iqr(snap)
    ref = p75 if p75 is not None else snap.baseline_p50
    if ref is None:
        return []
    delta = _pct_delta(snap.today, ref)
    if delta >= TRAINING_LOAD_SURGE_PCT:
        return [CautionSignal(code="TRAINING_LOAD_SURGE", delta_pct=round(delta * 100, 1), severity="caution")]
    if delta >= TRAINING_LOAD_SPIKE_PCT:
        return [CautionSignal(code="TRAINING_LOAD_SPIKE", delta_pct=round(delta * 100, 1), severity="info")]
    return []


def _eval_deep_sleep(snap: MetricSnapshot | None) -> list[CautionSignal]:
    """Deep sleep is the strongest single stage signal for recovery — it's
    when most of the parasympathetic restoration happens. We compare today's
    deep sleep to the user's own P25 (10-day variability anchor) so the rule
    is personal, not population-wide."""
    if not _signal_ready(snap):
        return []
    assert snap is not None and snap.today is not None
    p25, _ = _resolve_iqr(snap)
    ref = p25 if p25 is not None else snap.baseline_p50
    if ref is None:
        return []
    delta_hours = snap.today - ref
    if delta_hours <= DEEP_SLEEP_SEVERE_DEFICIT_HOURS:
        return [CautionSignal(code="LOW_DEEP_SLEEP_SEVERE", delta_hours=round(delta_hours, 2), severity="caution")]
    if delta_hours <= DEEP_SLEEP_DEFICIT_HOURS:
        return [CautionSignal(code="LOW_DEEP_SLEEP", delta_hours=round(delta_hours, 2), severity="caution")]
    return []


def _eval_rem_sleep(snap: MetricSnapshot | None) -> list[CautionSignal]:
    """REM is secondary to deep — it tracks cognitive recovery / mood / memory
    consolidation. We score it as `info` rather than `caution` to keep the
    bar high for status escalation."""
    if not _signal_ready(snap):
        return []
    assert snap is not None and snap.today is not None
    p25, _ = _resolve_iqr(snap)
    ref = p25 if p25 is not None else snap.baseline_p50
    if ref is None:
        return []
    delta_hours = snap.today - ref
    if delta_hours <= REM_SLEEP_DEFICIT_HOURS:
        return [CautionSignal(code="LOW_REM_SLEEP", delta_hours=round(delta_hours, 2), severity="info")]
    return []


def _eval_respiration(snap: MetricSnapshot | None) -> list[CautionSignal]:
    if snap is None or snap.today is None:
        return []
    if snap.n_days < MIN_BASELINE_DAYS:
        return []
    if snap.baseline_p50 is None:
        return []
    delta = _pct_delta(snap.today, snap.baseline_p50)
    if delta >= RESPIRATION_ELEVATED_PCT:
        return [CautionSignal(code="RESPIRATION_ELEVATED", delta_pct=round(delta * 100, 1), severity="info")]
    return []


def _trend_ready(snap: MetricSnapshot | None) -> bool:
    """A trend score requires both a recent sub-window median and a baseline
    median to compare against. We also require the baseline to be at least the
    spec's MIN_BASELINE_DAYS — otherwise the comparison is noise vs noise."""
    if snap is None:
        return False
    if snap.recent_p50 is None or snap.baseline_p50 is None:
        return False
    if snap.n_days < MIN_BASELINE_DAYS:
        return False
    if snap.recent_n_days < MIN_RECENT_DAYS:
        return False
    return True


def _eval_hrv_trend(snap: MetricSnapshot | None) -> list[CautionSignal]:
    """HRV downtrend = the last 7 days' HRV median is sustained below the
    28-day baseline median. Reads as 'you're not just having a bad day; your
    HRV has been suppressed for the past week.' Distinct from HRV_DECREASED
    (a one-day excursion vs P25)."""
    if not _trend_ready(snap):
        return []
    assert snap is not None and snap.recent_p50 is not None and snap.baseline_p50 is not None
    delta = _pct_delta(snap.recent_p50, snap.baseline_p50)
    if delta <= HRV_STRONG_DOWNTREND_PCT:
        return [CautionSignal(code="HRV_STRONG_DOWNTREND", delta_pct=round(delta * 100, 1), severity="caution")]
    if delta <= HRV_DOWNTREND_PCT:
        return [CautionSignal(code="HRV_DOWNTREND", delta_pct=round(delta * 100, 1), severity="caution")]
    return []


def _eval_rhr_trend(snap: MetricSnapshot | None) -> list[CautionSignal]:
    """RHR uptrend = the last 7 days' RHR median is sustained above the
    28-day baseline median. Reads as 'your resting heart rate has been
    elevated for the past week.' Distinct from RHR_ELEVATED (one-day spike)."""
    if not _trend_ready(snap):
        return []
    assert snap is not None and snap.recent_p50 is not None and snap.baseline_p50 is not None
    delta = _pct_delta(snap.recent_p50, snap.baseline_p50)
    if delta >= RHR_STRONG_UPTREND_PCT:
        return [CautionSignal(code="RHR_STRONG_UPTREND", delta_pct=round(delta * 100, 1), severity="caution")]
    if delta >= RHR_UPTREND_PCT:
        return [CautionSignal(code="RHR_UPTREND", delta_pct=round(delta * 100, 1), severity="caution")]
    return []


# ---------------------------------------------------------------------------
# Subjective state alignment
# ---------------------------------------------------------------------------


def _alignment(state: RecentState, has_caution: bool) -> str:
    """Compare deterministic caution presence vs user-reported state.

    `consistent`  — wearable shows strain AND user reports any strain symptom
    `divergent`   — exactly one side shows strain
    `neutral`     — neither side shows strain
    """
    user_reports_strain = any(
        [state.fatigue, state.poor_sleep, state.stress, state.soreness, state.low_appetite]
    )
    if has_caution and user_reports_strain:
        return "consistent"
    if has_caution != user_reports_strain:
        return "divergent"
    return "neutral"


# ---------------------------------------------------------------------------
# Focus area derivation
# ---------------------------------------------------------------------------

# Map each caution signal code → which lifestyle focus areas to suggest.
# Keep deterministic + lifestyle-only. Supplement implications flow through
# the stack analyzer + Evidence Library + AI assistant separately.
_FOCUS_BY_CODE: dict[str, tuple[str, ...]] = {
    "RHR_ELEVATED":          ("sleep", "hydration", "training_intensity"),
    "RHR_HIGHLY_ELEVATED":   ("sleep", "hydration", "training_intensity", "professional_review_if_persistent"),
    "HRV_DECREASED":         ("sleep", "hydration", "training_intensity"),
    "HRV_HIGHLY_DECREASED":  ("sleep", "hydration", "training_intensity", "professional_review_if_persistent"),
    "SLEEP_DEFICIT":         ("sleep",),
    "SLEEP_SEVERE_DEFICIT":  ("sleep", "training_intensity"),
    "TRAINING_LOAD_SPIKE":   ("training_volume",),
    "TRAINING_LOAD_SURGE":   ("training_volume", "training_intensity"),
    "RESPIRATION_ELEVATED":  ("hydration",),
    # Sleep-stage signals (ROI #1).
    "LOW_DEEP_SLEEP":        ("sleep", "stack_review"),
    "LOW_DEEP_SLEEP_SEVERE": ("sleep", "training_intensity", "stack_review"),
    "LOW_REM_SLEEP":         ("sleep",),
    # Trend codes — sustained drift across a week, not a one-day excursion.
    "HRV_DOWNTREND":         ("sleep", "training_intensity", "stack_review"),
    "HRV_STRONG_DOWNTREND":  ("sleep", "training_intensity", "stack_review", "professional_review_if_persistent"),
    "RHR_UPTREND":           ("sleep", "hydration", "training_intensity", "stack_review"),
    "RHR_STRONG_UPTREND":    ("sleep", "hydration", "training_intensity", "stack_review", "professional_review_if_persistent"),
}


# Map each caution signal code → which evidence-library topics to retrieve.
# Topics MUST match `evidence_cards.topic` strings used in the seeded library.
# This is the engine half of the Recovery → Evidence orchestration; the
# evidence_service half filters those topics down to `review_status='reviewed'`
# rows. New caution codes added here without matching evidence content will
# safely return empty lists from the service — content can lag the mapping.
_EVIDENCE_TOPICS_BY_CODE: dict[str, tuple[str, ...]] = {
    # Single-day excursions
    "RHR_ELEVATED":          ("elevated_resting_hr",),
    "RHR_HIGHLY_ELEVATED":   ("elevated_resting_hr",),
    "HRV_DECREASED":         ("low_hrv",),
    "HRV_HIGHLY_DECREASED":  ("low_hrv",),
    "SLEEP_DEFICIT":         ("insufficient_sleep", "caffeine_and_sleep"),
    "SLEEP_SEVERE_DEFICIT":  ("insufficient_sleep", "caffeine_and_sleep"),
    "TRAINING_LOAD_SPIKE":   ("training_load_increase",),
    "TRAINING_LOAD_SURGE":   ("training_load_increase",),
    "RESPIRATION_ELEVATED":  ("hydration_and_electrolytes",),
    # Sustained drift across the past week — distinct topics from one-day codes
    "HRV_DOWNTREND":         ("low_hrv", "alcohol_and_hrv", "stress_and_hrv"),
    "HRV_STRONG_DOWNTREND":  ("low_hrv", "alcohol_and_hrv", "stress_and_hrv"),
    "RHR_UPTREND":           ("elevated_resting_hr", "hydration_and_electrolytes"),
    "RHR_STRONG_UPTREND":    ("elevated_resting_hr", "hydration_and_electrolytes"),
    # Sleep stages — pull supplement-relevant topics so the stack ↔ recovery
    # join can fire automatically when the user already has these in their stack
    "LOW_DEEP_SLEEP":         ("magnesium_and_sleep", "alcohol_and_sleep"),
    "LOW_DEEP_SLEEP_SEVERE":  ("magnesium_and_sleep", "alcohol_and_sleep", "caffeine_and_sleep"),
    "LOW_REM_SLEEP":          ("magnesium_and_sleep",),
}


def _evidence_topics(signals: list[CautionSignal]) -> list[str]:
    """Deterministic ordered union of evidence topics triggered by the signals.
    Same dedup pattern as _focus_areas; iteration order is the order signals
    were emitted, which is itself deterministic."""
    seen: list[str] = []
    for sig in signals:
        for topic in _EVIDENCE_TOPICS_BY_CODE.get(sig.code, ()):
            if topic not in seen:
                seen.append(topic)
    return seen


def _focus_areas(signals: list[CautionSignal]) -> list[str]:
    """Deterministic ordered union of focus codes triggered by the signals."""
    seen: list[str] = []
    for sig in signals:
        for code in _FOCUS_BY_CODE.get(sig.code, ()):
            if code not in seen:
                seen.append(code)
    return seen


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------


def _bump_uncertainty(level: str) -> str:
    """Raise uncertainty one level (low→medium→high), capping at high."""
    return {"low": "medium", "medium": "high", "high": "high"}.get(level, level)


def analyze(payload: RecoveryAnalyzerInput) -> RecoveryAnalyzerOutput:
    """Run the deterministic recovery analyzer.

    Progressive-enhancement path (docs/product/recovery-dashboard-design.md):
    only the CORE signals (resting HR + HRV) are required for a reading. If
    either core signal is not ready (<7 days baseline or absent today), the
    analyzer reports `insufficient_data`. Missing ENHANCING signals (sleep,
    training load, respiration) never block a reading — they are listed in
    `missing_data_warnings` so the client can nudge the user to add them, and
    they raise the uncertainty level rather than erroring.

    Determinism: identical input must produce identical output. No randomness,
    no time-of-day branching, no LLM, no external IO.
    """
    metrics = payload.metrics
    missing: list[str] = list(payload.missing_signals)

    # Determine whether each core + enhancing signal can be evaluated. All
    # not-ready signals go into `missing` so the client can map them to
    # enrichment nudges; only core gaps trigger insufficient_data.
    for key in (*CORE_SIGNALS, *ENHANCING_SIGNALS):
        snap = metrics.get(key)
        if not _signal_ready(snap) and key not in missing:
            missing.append(key)

    # Insufficient-data short-circuit: only when a CORE signal is unusable.
    if any(k in missing for k in CORE_SIGNALS):
        return RecoveryAnalyzerOutput(
            recovery_status="insufficient_data",
            uncertainty_level="high",
            caution_signals=[],
            suggested_focus_areas=[],
            subjective_state_alignment="neutral",
            missing_data_warnings=missing,
            rules_version=RULES_VERSION,
        )

    # All key signals ready → evaluate each.
    signals: list[CautionSignal] = []
    signals += _eval_resting_hr(metrics.get("resting_hr_bpm"))
    signals += _eval_hrv(metrics.get("hrv_sdnn_ms"))
    signals += _eval_sleep(metrics.get("sleep_hours"))
    signals += _eval_training_load(metrics.get("training_load_7d"))
    signals += _eval_respiration(metrics.get("respiration_rate"))
    # Sleep-stage evaluators (ROI #1). Optional signals — gracefully skipped
    # when the source didn't record stages (legacy AW / Garmin only).
    signals += _eval_deep_sleep(metrics.get("deep_sleep_hours"))
    signals += _eval_rem_sleep(metrics.get("rem_sleep_hours"))
    # Trend evaluators — same signals, different question: "Is this a one-day
    # excursion or a sustained drift across the past week?"
    signals += _eval_hrv_trend(metrics.get("hrv_sdnn_ms"))
    signals += _eval_rhr_trend(metrics.get("resting_hr_bpm"))

    caution_count = sum(1 for s in signals if s.severity == "caution")
    if caution_count >= STRAINED_CAUTION_COUNT:
        status: str = "strained"
        uncertainty: str = "medium"
    elif caution_count >= 1:
        status = "balanced"
        uncertainty = "medium"
    else:
        status = "fresh"
        uncertainty = "low"

    has_caution_in_signals = caution_count >= 1
    alignment = _alignment(payload.recent_state, has_caution_in_signals)

    # Divergent alignment bumps uncertainty up one level — wearable + subjective
    # disagreed, so the AI assistant should be more cautious in its framing.
    if alignment == "divergent" and uncertainty == "low":
        uncertainty = "medium"
    elif alignment == "divergent" and uncertainty == "medium":
        uncertainty = "high"

    # Progressive enhancement: a reading built without sleep is less certain.
    # Sleep is the strongest enhancing signal, so its absence raises uncertainty
    # one level rather than blocking the read.
    if "sleep_hours" in missing:
        uncertainty = _bump_uncertainty(uncertainty)

    return RecoveryAnalyzerOutput(
        recovery_status=status,  # type: ignore[arg-type]
        uncertainty_level=uncertainty,  # type: ignore[arg-type]
        caution_signals=signals,
        suggested_focus_areas=_focus_areas(signals),
        subjective_state_alignment=alignment,  # type: ignore[arg-type]
        missing_data_warnings=missing,
        suggested_evidence_topics=_evidence_topics(signals),
        rules_version=RULES_VERSION,
    )
