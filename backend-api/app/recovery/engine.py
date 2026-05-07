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

RULES_VERSION = "recovery-1.0.0"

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
TRAINING_LOAD_SPIKE_PCT = 0.30  # +30% over baseline_p75
TRAINING_LOAD_SURGE_PCT = 0.60
RESPIRATION_ELEVATED_PCT = 0.15

# Status thresholds — count of `caution`-severity signals that flips the
# overall status. Tuned conservatively: even one caution signal moves us off
# `fresh`; two caution signals moves us to `strained`.
STRAINED_CAUTION_COUNT = 2

# Which signals are required for a non-`insufficient_data` reading.
KEY_SIGNALS = ("resting_hr_bpm", "hrv_sdnn_ms", "sleep_hours")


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
}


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


def analyze(payload: RecoveryAnalyzerInput) -> RecoveryAnalyzerOutput:
    """Run the deterministic recovery analyzer.

    Insufficient-data path: if any KEY_SIGNAL is not ready (missing today or
    <7 days baseline), the analyzer reports `insufficient_data` rather than
    fabricating a status. Missing-data warnings list every signal that wasn't
    usable.

    Determinism: identical input must produce identical output. No randomness,
    no time-of-day branching, no LLM, no external IO.
    """
    metrics = payload.metrics
    missing: list[str] = list(payload.missing_signals)

    # Determine whether each key signal can be evaluated.
    for key in KEY_SIGNALS:
        snap = metrics.get(key)
        if not _signal_ready(snap):
            if key not in missing:
                missing.append(key)

    # Insufficient-data short-circuit.
    if any(k in missing for k in KEY_SIGNALS):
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

    return RecoveryAnalyzerOutput(
        recovery_status=status,  # type: ignore[arg-type]
        uncertainty_level=uncertainty,  # type: ignore[arg-type]
        caution_signals=signals,
        suggested_focus_areas=_focus_areas(signals),
        subjective_state_alignment=alignment,  # type: ignore[arg-type]
        missing_data_warnings=missing,
        rules_version=RULES_VERSION,
    )
