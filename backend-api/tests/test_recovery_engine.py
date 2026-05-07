"""Tests for app.recovery.engine — the deterministic recovery analyzer.

Coverage:
  1. Insufficient-data path (n_days < 7 or missing today)
  2. `fresh` status when no caution signals fire
  3. Single caution signal -> `balanced`
  4. Two caution signals -> `strained`
  5. Each per-signal threshold fires correctly
  6. Determinism: same input twice -> identical output
  7. Subjective alignment: consistent / divergent / neutral
  8. Focus areas derived from signals deterministically
"""

from __future__ import annotations

import pytest

from app.recovery.engine import RULES_VERSION, analyze
from app.recovery.models import MetricSnapshot, RecentState, RecoveryAnalyzerInput


def _input(
    *,
    rhr=None,
    hrv=None,
    sleep=None,
    training_load=None,
    respiration=None,
    recent_state=None,
    missing=None,
) -> RecoveryAnalyzerInput:
    """Build a minimal input. Each metric is a tuple (today, p25, p50, p75, n_days)."""
    metrics: dict[str, MetricSnapshot] = {}
    if rhr is not None:
        metrics["resting_hr_bpm"] = MetricSnapshot(
            today=rhr[0], baseline_p25=rhr[1], baseline_p50=rhr[2], baseline_p75=rhr[3], n_days=rhr[4]
        )
    if hrv is not None:
        metrics["hrv_sdnn_ms"] = MetricSnapshot(
            today=hrv[0], baseline_p25=hrv[1], baseline_p50=hrv[2], baseline_p75=hrv[3], n_days=hrv[4]
        )
    if sleep is not None:
        metrics["sleep_hours"] = MetricSnapshot(
            today=sleep[0], baseline_p25=sleep[1], baseline_p50=sleep[2], baseline_p75=sleep[3], n_days=sleep[4]
        )
    if training_load is not None:
        metrics["training_load_7d"] = MetricSnapshot(
            today=training_load[0],
            baseline_p25=training_load[1],
            baseline_p50=training_load[2],
            baseline_p75=training_load[3],
            n_days=training_load[4],
        )
    if respiration is not None:
        metrics["respiration_rate"] = MetricSnapshot(
            today=respiration[0],
            baseline_p25=respiration[1],
            baseline_p50=respiration[2],
            baseline_p75=respiration[3],
            n_days=respiration[4],
        )

    return RecoveryAnalyzerInput(
        user_id="00000000-0000-0000-0000-000000000001",
        as_of="2026-05-04",
        metrics=metrics,
        recent_state=recent_state or RecentState(),
        missing_signals=missing or [],
    )


# ---------------------------------------------------------------------------
# Insufficient data
# ---------------------------------------------------------------------------


class TestInsufficientData:
    def test_no_metrics_at_all(self):
        out = analyze(_input())
        assert out.recovery_status == "insufficient_data"
        assert out.uncertainty_level == "high"
        assert "resting_hr_bpm" in out.missing_data_warnings
        assert "hrv_sdnn_ms" in out.missing_data_warnings
        assert "sleep_hours" in out.missing_data_warnings
        assert out.caution_signals == []

    def test_first_day_user_baseline_too_short(self):
        # Today's value present but baseline only 3 days
        out = analyze(_input(
            rhr=(60, 55, 58, 62, 3),
            hrv=(50, 45, 50, 55, 3),
            sleep=(7.0, 6.5, 7.5, 8.0, 3),
        ))
        assert out.recovery_status == "insufficient_data"
        assert "resting_hr_bpm" in out.missing_data_warnings

    def test_one_key_signal_missing(self):
        # RHR + HRV ready but sleep missing today -> still insufficient
        out = analyze(_input(
            rhr=(60, 55, 58, 62, 28),
            hrv=(50, 45, 50, 55, 28),
            sleep=(None, 6.5, 7.5, 8.0, 28),
        ))
        assert out.recovery_status == "insufficient_data"
        assert "sleep_hours" in out.missing_data_warnings


# ---------------------------------------------------------------------------
# Status thresholds
# ---------------------------------------------------------------------------


class TestStatus:
    def test_fresh_when_all_signals_within_baseline(self):
        out = analyze(_input(
            rhr=(58, 55, 58, 62, 28),
            hrv=(55, 50, 55, 60, 28),
            sleep=(7.5, 7.0, 7.5, 8.0, 28),
        ))
        assert out.recovery_status == "fresh"
        assert out.uncertainty_level == "low"
        assert out.caution_signals == []

    def test_balanced_when_one_caution_signal(self):
        # Sleep 1.2h below p25 → SLEEP_DEFICIT (caution).
        # RHR + HRV are within baseline.
        out = analyze(_input(
            rhr=(58, 55, 58, 62, 28),
            hrv=(55, 50, 55, 60, 28),
            sleep=(5.8, 7.0, 7.5, 8.0, 28),
        ))
        assert out.recovery_status == "balanced"
        codes = [s.code for s in out.caution_signals]
        assert "SLEEP_DEFICIT" in codes

    def test_strained_when_two_caution_signals(self):
        # Sleep 1.5h below + HRV 25% under p25 → two caution signals.
        out = analyze(_input(
            rhr=(58, 55, 58, 62, 28),
            hrv=(35, 50, 55, 60, 28),  # today=35 vs p25=50 → -30% (HIGHLY_DECREASED)
            sleep=(5.5, 7.0, 7.5, 8.0, 28),  # -1.5h vs p25 → SLEEP_DEFICIT
        ))
        assert out.recovery_status == "strained"
        codes = [s.code for s in out.caution_signals]
        assert "HRV_HIGHLY_DECREASED" in codes
        assert "SLEEP_DEFICIT" in codes


# ---------------------------------------------------------------------------
# Per-signal thresholds
# ---------------------------------------------------------------------------


class TestSignals:
    BASELINE_OK = dict(
        rhr=(58, 55, 58, 62, 28),
        hrv=(55, 50, 55, 60, 28),
        sleep=(7.5, 7.0, 7.5, 8.0, 28),
    )

    def test_rhr_elevated_at_5_pct(self):
        # today 67 vs p75 62 → +8% → RHR_ELEVATED
        out = analyze(_input(**{**self.BASELINE_OK, "rhr": (67, 55, 58, 62, 28)}))
        assert any(s.code == "RHR_ELEVATED" for s in out.caution_signals)

    def test_rhr_highly_elevated_at_12_pct(self):
        # today 70 vs p75 62 → +12.9% → RHR_HIGHLY_ELEVATED
        out = analyze(_input(**{**self.BASELINE_OK, "rhr": (70, 55, 58, 62, 28)}))
        assert any(s.code == "RHR_HIGHLY_ELEVATED" for s in out.caution_signals)

    def test_hrv_decreased_at_minus_15_pct(self):
        # today 42 vs p25 50 → -16% → HRV_DECREASED
        out = analyze(_input(**{**self.BASELINE_OK, "hrv": (42, 50, 55, 60, 28)}))
        assert any(s.code == "HRV_DECREASED" for s in out.caution_signals)

    def test_sleep_severe_deficit_at_minus_2h(self):
        # today 4.5 vs p25 7.0 → -2.5h → SLEEP_SEVERE_DEFICIT
        out = analyze(_input(**{**self.BASELINE_OK, "sleep": (4.5, 7.0, 7.5, 8.0, 28)}))
        assert any(s.code == "SLEEP_SEVERE_DEFICIT" for s in out.caution_signals)

    def test_training_load_spike_is_info_not_caution(self):
        # Spike fires at +30% over p75; default severity is `info`, so it should
        # NOT push the status to balanced/strained on its own.
        out = analyze(_input(
            **self.BASELINE_OK,
            training_load=(720, 400, 480, 540, 28),  # today 720 vs p75 540 = +33.3%
        ))
        assert any(s.code == "TRAINING_LOAD_SPIKE" and s.severity == "info" for s in out.caution_signals)
        # Status stays fresh because no `caution`-severity signals fired.
        assert out.recovery_status == "fresh"

    def test_training_load_surge_is_caution(self):
        # +60% over p75 → SURGE → caution severity
        out = analyze(_input(
            **self.BASELINE_OK,
            training_load=(870, 400, 480, 540, 28),
        ))
        assert any(s.code == "TRAINING_LOAD_SURGE" and s.severity == "caution" for s in out.caution_signals)


# ---------------------------------------------------------------------------
# Subjective alignment
# ---------------------------------------------------------------------------


class TestSubjectiveAlignment:
    def test_neutral_when_no_signals_no_state(self):
        out = analyze(_input(
            rhr=(58, 55, 58, 62, 28),
            hrv=(55, 50, 55, 60, 28),
            sleep=(7.5, 7.0, 7.5, 8.0, 28),
        ))
        assert out.subjective_state_alignment == "neutral"

    def test_consistent_when_signals_and_state_both_strain(self):
        out = analyze(_input(
            rhr=(58, 55, 58, 62, 28),
            hrv=(55, 50, 55, 60, 28),
            sleep=(5.8, 7.0, 7.5, 8.0, 28),  # caution signal
            recent_state=RecentState(fatigue=True, poor_sleep=True),
        ))
        assert out.subjective_state_alignment == "consistent"

    def test_divergent_when_signals_say_strain_but_user_feels_fine(self):
        out = analyze(_input(
            rhr=(58, 55, 58, 62, 28),
            hrv=(55, 50, 55, 60, 28),
            sleep=(5.8, 7.0, 7.5, 8.0, 28),
            recent_state=RecentState(),  # nothing
        ))
        assert out.subjective_state_alignment == "divergent"
        # Divergent should bump uncertainty.
        assert out.uncertainty_level in ("medium", "high")

    def test_divergent_when_user_feels_strained_but_signals_clean(self):
        out = analyze(_input(
            rhr=(58, 55, 58, 62, 28),
            hrv=(55, 50, 55, 60, 28),
            sleep=(7.5, 7.0, 7.5, 8.0, 28),
            recent_state=RecentState(fatigue=True, stress=True),
        ))
        assert out.subjective_state_alignment == "divergent"


# ---------------------------------------------------------------------------
# Focus areas
# ---------------------------------------------------------------------------


class TestFocusAreas:
    def test_no_signals_no_focus(self):
        out = analyze(_input(
            rhr=(58, 55, 58, 62, 28),
            hrv=(55, 50, 55, 60, 28),
            sleep=(7.5, 7.0, 7.5, 8.0, 28),
        ))
        assert out.suggested_focus_areas == []

    def test_sleep_deficit_suggests_sleep(self):
        out = analyze(_input(
            rhr=(58, 55, 58, 62, 28),
            hrv=(55, 50, 55, 60, 28),
            sleep=(5.8, 7.0, 7.5, 8.0, 28),
        ))
        assert "sleep" in out.suggested_focus_areas

    def test_no_supplement_codes_in_focus_areas(self):
        # Supplements are out-of-scope for this analyzer.
        out = analyze(_input(
            rhr=(70, 55, 58, 62, 28),  # highly elevated
            hrv=(35, 50, 55, 60, 28),  # highly decreased
            sleep=(5.5, 7.0, 7.5, 8.0, 28),  # severe deficit
        ))
        for code in out.suggested_focus_areas:
            assert "magnesium" not in code.lower()
            assert "vitamin" not in code.lower()
            assert "supplement" not in code.lower()


# ---------------------------------------------------------------------------
# Determinism
# ---------------------------------------------------------------------------


class TestDeterminism:
    def test_same_input_produces_identical_output(self):
        payload = _input(
            rhr=(67, 55, 58, 62, 28),
            hrv=(42, 50, 55, 60, 28),
            sleep=(5.8, 7.0, 7.5, 8.0, 28),
            training_load=(700, 400, 480, 540, 28),
            recent_state=RecentState(fatigue=True),
        )
        a = analyze(payload)
        b = analyze(payload)
        assert a.model_dump() == b.model_dump()

    def test_rules_version_is_pinned(self):
        out = analyze(_input(
            rhr=(58, 55, 58, 62, 28),
            hrv=(55, 50, 55, 60, 28),
            sleep=(7.5, 7.0, 7.5, 8.0, 28),
        ))
        assert out.rules_version == RULES_VERSION
        assert RULES_VERSION == "recovery-1.0.0"


# ---------------------------------------------------------------------------
# Missing-signals plumbing
# ---------------------------------------------------------------------------


class TestMissingSignals:
    def test_caller_supplied_missing_signal_propagates(self):
        out = analyze(_input(
            rhr=(58, 55, 58, 62, 28),
            hrv=(55, 50, 55, 60, 28),
            sleep=(7.5, 7.0, 7.5, 8.0, 28),
            missing=["respiration"],
        ))
        assert "respiration" in out.missing_data_warnings

    def test_iqr_shorthand_is_honored(self):
        # Pass baseline_iqr instead of explicit p25/p75; result should match.
        from app.recovery.models import MetricSnapshot
        payload = RecoveryAnalyzerInput(
            user_id="u1",
            as_of="2026-05-04",
            metrics={
                "resting_hr_bpm": MetricSnapshot(today=58, baseline_p50=58, baseline_iqr=[55, 62], n_days=28),
                "hrv_sdnn_ms": MetricSnapshot(today=55, baseline_p50=55, baseline_iqr=[50, 60], n_days=28),
                "sleep_hours": MetricSnapshot(today=7.5, baseline_p50=7.5, baseline_iqr=[7.0, 8.0], n_days=28),
            },
            recent_state=RecentState(),
        )
        out = analyze(payload)
        assert out.recovery_status == "fresh"
