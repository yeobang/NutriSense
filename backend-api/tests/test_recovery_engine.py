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

    def test_core_signal_missing_is_insufficient(self):
        # HRV core signal missing today -> insufficient even with RHR + sleep.
        out = analyze(_input(
            rhr=(60, 55, 58, 62, 28),
            hrv=(None, 45, 50, 55, 28),
            sleep=(7.5, 6.5, 7.5, 8.0, 28),
        ))
        assert out.recovery_status == "insufficient_data"
        assert "hrv_sdnn_ms" in out.missing_data_warnings

    def test_sleep_missing_still_produces_reading(self):
        # Progressive enhancement: RHR + HRV ready, sleep missing -> a real
        # reading is produced (NOT insufficient), sleep is surfaced for an
        # enrichment nudge, and uncertainty is bumped because sleep is absent.
        out = analyze(_input(
            rhr=(60, 55, 58, 62, 28),
            hrv=(50, 45, 50, 55, 28),
            sleep=(None, 6.5, 7.5, 8.0, 28),
        ))
        assert out.recovery_status != "insufficient_data"
        assert "sleep_hours" in out.missing_data_warnings
        assert out.uncertainty_level in ("medium", "high")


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
        assert RULES_VERSION == "recovery-1.2.0"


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


# ---------------------------------------------------------------------------
# Trend evaluators (recovery-1.1.0)
# ---------------------------------------------------------------------------


def _trend_payload(*, hrv_recent=None, hrv_baseline=None, hrv_today=None,
                   rhr_recent=None, rhr_baseline=None, rhr_today=None,
                   recent_n=7, baseline_n=28) -> RecoveryAnalyzerInput:
    """Build a payload with trend-aware HRV/RHR snapshots. Other key signals
    are pinned to a clean baseline so the trend code is what fires."""
    metrics: dict[str, MetricSnapshot] = {
        "resting_hr_bpm": MetricSnapshot(
            today=rhr_today if rhr_today is not None else 58,
            baseline_p50=rhr_baseline if rhr_baseline is not None else 58,
            baseline_p25=(rhr_baseline or 58) - 3,
            baseline_p75=(rhr_baseline or 58) + 3,
            n_days=baseline_n,
            recent_p50=rhr_recent,
            recent_n_days=recent_n,
        ),
        "hrv_sdnn_ms": MetricSnapshot(
            today=hrv_today if hrv_today is not None else 55,
            baseline_p50=hrv_baseline if hrv_baseline is not None else 55,
            baseline_p25=(hrv_baseline or 55) - 5,
            baseline_p75=(hrv_baseline or 55) + 5,
            n_days=baseline_n,
            recent_p50=hrv_recent,
            recent_n_days=recent_n,
        ),
        "sleep_hours": MetricSnapshot(
            today=7.5, baseline_p50=7.5, baseline_p25=7.0, baseline_p75=8.0, n_days=baseline_n
        ),
    }
    return RecoveryAnalyzerInput(
        user_id="u1", as_of="2026-05-04", metrics=metrics, recent_state=RecentState()
    )


class TestHRVDowntrend:
    def test_hrv_downtrend_at_minus_10_pct(self):
        # 7d median (50ms) is 10% below 28d baseline (55.6ms ~ 50/0.9). Today clean.
        out = analyze(_trend_payload(hrv_recent=50.0, hrv_baseline=55.6, hrv_today=55.0))
        codes = [s.code for s in out.caution_signals]
        assert "HRV_DOWNTREND" in codes

    def test_hrv_strong_downtrend_at_minus_20_pct(self):
        out = analyze(_trend_payload(hrv_recent=44.0, hrv_baseline=55.0, hrv_today=55.0))
        codes = [s.code for s in out.caution_signals]
        assert "HRV_STRONG_DOWNTREND" in codes
        assert "HRV_DOWNTREND" not in codes  # mutually exclusive — strong wins

    def test_no_trend_when_recent_window_too_thin(self):
        # Only 3 of last 7 days had data — below MIN_RECENT_DAYS=4, score skipped
        out = analyze(_trend_payload(
            hrv_recent=44.0, hrv_baseline=55.0, hrv_today=55.0, recent_n=3
        ))
        codes = [s.code for s in out.caution_signals]
        assert all("HRV_DOWNTREND" not in c for c in codes)
        assert all("HRV_STRONG_DOWNTREND" not in c for c in codes)

    def test_no_trend_when_recent_p50_missing(self):
        out = analyze(_trend_payload(hrv_recent=None, hrv_baseline=55.0, hrv_today=55.0))
        codes = [s.code for s in out.caution_signals]
        assert "HRV_DOWNTREND" not in codes


class TestRHRUptrend:
    def test_rhr_uptrend_at_plus_5_pct(self):
        # 7d median (62) is +5.1% above 28d baseline (59). Today clean (vs P75=62).
        out = analyze(_trend_payload(rhr_recent=62.0, rhr_baseline=59.0, rhr_today=58.0))
        codes = [s.code for s in out.caution_signals]
        assert "RHR_UPTREND" in codes

    def test_rhr_strong_uptrend_at_plus_10_pct(self):
        out = analyze(_trend_payload(rhr_recent=66.0, rhr_baseline=59.0, rhr_today=58.0))
        codes = [s.code for s in out.caution_signals]
        assert "RHR_STRONG_UPTREND" in codes


class TestTrendStatusEscalation:
    def test_two_trend_signals_alone_make_strained(self):
        # HRV down + RHR up — two cautions, no single-day flags. Should hit strained.
        out = analyze(_trend_payload(
            hrv_recent=44.0, hrv_baseline=55.0, hrv_today=55.0,
            rhr_recent=62.0, rhr_baseline=59.0, rhr_today=58.0,
        ))
        codes = [s.code for s in out.caution_signals]
        assert "HRV_STRONG_DOWNTREND" in codes
        assert "RHR_UPTREND" in codes
        assert out.recovery_status == "strained"

    def test_trend_codes_pull_in_stack_review_focus(self):
        out = analyze(_trend_payload(hrv_recent=44.0, hrv_baseline=55.0, hrv_today=55.0))
        assert "stack_review" in out.suggested_focus_areas

    def test_rules_version_bumped(self):
        out = analyze(_trend_payload())
        assert out.rules_version == "recovery-1.2.0"


# ---------------------------------------------------------------------------
# Sleep stage evaluators (recovery-1.1.0 / ROI #1)
# ---------------------------------------------------------------------------


def _stage_payload(*, deep_today=None, deep_p25=None, deep_p50=None,
                   rem_today=None, rem_p25=None, rem_p50=None,
                   include_hrv=True) -> RecoveryAnalyzerInput:
    """Build a payload that covers KEY_SIGNALS so we can score sleep-stage
    optionals. include_hrv toggles HRV presence; without HRV the engine
    short-circuits to insufficient_data and no stage signal can fire."""
    metrics: dict[str, MetricSnapshot] = {
        "resting_hr_bpm": MetricSnapshot(today=58, baseline_p50=58, baseline_p25=55, baseline_p75=62, n_days=28),
        "sleep_hours":    MetricSnapshot(today=7.5, baseline_p50=7.5, baseline_p25=7.0, baseline_p75=8.0, n_days=28),
    }
    if include_hrv:
        metrics["hrv_sdnn_ms"] = MetricSnapshot(today=55, baseline_p50=55, baseline_p25=50, baseline_p75=60, n_days=28)
    if deep_today is not None:
        metrics["deep_sleep_hours"] = MetricSnapshot(
            today=deep_today,
            baseline_p25=deep_p25 if deep_p25 is not None else 1.0,
            baseline_p50=deep_p50 if deep_p50 is not None else 1.2,
            baseline_p75=(deep_p50 or 1.2) + 0.3,
            n_days=28,
        )
    if rem_today is not None:
        metrics["rem_sleep_hours"] = MetricSnapshot(
            today=rem_today,
            baseline_p25=rem_p25 if rem_p25 is not None else 1.5,
            baseline_p50=rem_p50 if rem_p50 is not None else 1.8,
            baseline_p75=(rem_p50 or 1.8) + 0.3,
            n_days=28,
        )
    return RecoveryAnalyzerInput(
        user_id="u1", as_of="2026-05-04", metrics=metrics, recent_state=RecentState()
    )


class TestDeepSleep:
    def test_low_deep_sleep_at_minus_24min_under_p25(self):
        # P25 = 1.0h, today = 0.6h → -0.4h delta = LOW_DEEP_SLEEP
        out = analyze(_stage_payload(deep_today=0.6, deep_p25=1.0))
        codes = [s.code for s in out.caution_signals]
        assert "LOW_DEEP_SLEEP" in codes

    def test_low_deep_sleep_severe_at_minus_48min(self):
        out = analyze(_stage_payload(deep_today=0.2, deep_p25=1.0))
        codes = [s.code for s in out.caution_signals]
        assert "LOW_DEEP_SLEEP_SEVERE" in codes
        assert "LOW_DEEP_SLEEP" not in codes  # severe wins

    def test_normal_deep_sleep_no_signal(self):
        out = analyze(_stage_payload(deep_today=1.1, deep_p25=1.0))
        codes = [s.code for s in out.caution_signals]
        assert all("DEEP_SLEEP" not in c for c in codes)

    def test_deep_sleep_skipped_when_hrv_missing(self):
        # KEY_SIGNALS gating: HRV missing → insufficient_data short-circuit,
        # stage evaluators never run.
        out = analyze(_stage_payload(deep_today=0.2, deep_p25=1.0, include_hrv=False))
        assert out.recovery_status == "insufficient_data"
        assert out.caution_signals == []

    def test_low_deep_sleep_alone_makes_balanced(self):
        # One caution signal → balanced
        out = analyze(_stage_payload(deep_today=0.5, deep_p25=1.0))
        assert out.recovery_status == "balanced"

    def test_two_stage_signals_make_strained(self):
        # Both deep + REM very low → 2 cautions (LOW_DEEP_SLEEP_SEVERE + LOW_REM_SLEEP)
        out = analyze(_stage_payload(
            deep_today=0.2, deep_p25=1.0,
            rem_today=0.5, rem_p25=1.5,
        ))
        codes = [s.code for s in out.caution_signals]
        assert "LOW_DEEP_SLEEP_SEVERE" in codes
        assert "LOW_REM_SLEEP" in codes
        # REM is `info` severity though → only 1 caution-severity → balanced not strained
        assert out.recovery_status == "balanced"

    def test_low_deep_sleep_pulls_in_stack_review_focus(self):
        out = analyze(_stage_payload(deep_today=0.5, deep_p25=1.0))
        assert "stack_review" in out.suggested_focus_areas


class TestREMSleep:
    def test_low_rem_is_info_severity(self):
        out = analyze(_stage_payload(rem_today=0.9, rem_p25=1.5))
        rem_signals = [s for s in out.caution_signals if s.code == "LOW_REM_SLEEP"]
        assert len(rem_signals) == 1
        assert rem_signals[0].severity == "info"

    def test_rem_above_p25_no_signal(self):
        out = analyze(_stage_payload(rem_today=1.6, rem_p25=1.5))
        codes = [s.code for s in out.caution_signals]
        assert "LOW_REM_SLEEP" not in codes


# ---------------------------------------------------------------------------
# Recovery → Evidence Library orchestration (recovery-1.1.0)
# ---------------------------------------------------------------------------


class TestSuggestedEvidenceTopics:
    def test_fresh_status_has_no_topics(self):
        # All signals clean → no caution → no topics.
        out = analyze(_input(
            rhr=(58, 55, 58, 62, 28),
            hrv=(55, 50, 55, 60, 28),
            sleep=(7.5, 7.0, 7.5, 8.0, 28),
        ))
        assert out.recovery_status == "fresh"
        assert out.suggested_evidence_topics == []

    def test_insufficient_data_has_no_topics(self):
        # No metrics → insufficient_data short-circuit → no topics derived.
        out = analyze(_input())
        assert out.recovery_status == "insufficient_data"
        assert out.suggested_evidence_topics == []

    def test_rhr_elevated_maps_to_elevated_resting_hr(self):
        out = analyze(_input(
            rhr=(75, 55, 58, 65, 28),  # +15% over P75 → RHR_HIGHLY_ELEVATED
            hrv=(55, 50, 55, 60, 28),
            sleep=(7.5, 7.0, 7.5, 8.0, 28),
        ))
        assert "elevated_resting_hr" in out.suggested_evidence_topics

    def test_low_hrv_maps_to_low_hrv_topic(self):
        out = analyze(_input(
            rhr=(58, 55, 58, 62, 28),
            hrv=(35, 50, 55, 60, 28),  # well under P25 → HRV_HIGHLY_DECREASED
            sleep=(7.5, 7.0, 7.5, 8.0, 28),
        ))
        assert "low_hrv" in out.suggested_evidence_topics

    def test_sleep_deficit_maps_to_caffeine_and_sleep(self):
        out = analyze(_input(
            rhr=(58, 55, 58, 62, 28),
            hrv=(55, 50, 55, 60, 28),
            sleep=(5.5, 7.0, 7.5, 8.0, 28),  # -1.5h vs P25 → SLEEP_DEFICIT
        ))
        assert "insufficient_sleep" in out.suggested_evidence_topics
        assert "caffeine_and_sleep" in out.suggested_evidence_topics

    def test_low_deep_sleep_maps_to_magnesium_and_alcohol(self):
        out = analyze(_stage_payload(deep_today=0.6, deep_p25=1.0))
        topics = out.suggested_evidence_topics
        assert "magnesium_and_sleep" in topics
        assert "alcohol_and_sleep" in topics

    def test_hrv_strong_downtrend_maps_to_alcohol_and_stress(self):
        out = analyze(_trend_payload(hrv_recent=44.0, hrv_baseline=55.0, hrv_today=55.0))
        topics = out.suggested_evidence_topics
        assert "low_hrv" in topics
        assert "alcohol_and_hrv" in topics
        assert "stress_and_hrv" in topics

    def test_topics_are_deduped_and_ordered(self):
        # Multiple signals produce overlapping topics; result preserves first
        # appearance order and dedupes.
        out = analyze(_input(
            rhr=(75, 55, 58, 65, 28),       # → elevated_resting_hr
            hrv=(35, 50, 55, 60, 28),       # → low_hrv
            sleep=(5.5, 7.0, 7.5, 8.0, 28), # → insufficient_sleep + caffeine_and_sleep
        ))
        topics = out.suggested_evidence_topics
        # Order matches signal emission order: RHR → HRV → sleep
        assert topics.index("elevated_resting_hr") < topics.index("low_hrv")
        assert topics.index("low_hrv") < topics.index("insufficient_sleep")
        # Dedupe: each topic appears at most once
        assert len(topics) == len(set(topics))
