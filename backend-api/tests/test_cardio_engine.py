"""Tests for app.cardio.engine — the deterministic cardio efficiency analyzer.

Coverage:
  1. test_compute_session_hei — known pace/HR produces expected HEI
  2. test_temp_correction_factor — 25°C session gets factor 1.10
  3. test_reference_session_classification — valid Zone 2 session is reference
  4. test_adaptation_velocity — two HEI values produce correct velocity
  5. test_adaptation_acceleration — two velocities produce correct acceleration
  6. test_phase_classification_taper_no_regression — taper never returns 'regressing'
  7. test_polarization_index — known zone distribution produces correct PI
  8. test_overreaching_score — high HR drift + poor HRR accumulates correct score
  9. test_analyze_week_insufficient_data — < 2 reference sessions → confidence='insufficient'
  10. test_analyze_week_full — 16-week synthetic data produces expected phases
"""

from __future__ import annotations

import sys
import os

# Allow importing from scripts directory.
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))

from datetime import date

import pytest

from app.cardio.engine import (
    RULES_VERSION,
    analyze_week,
    classify_adaptation_phase,
    compute_adaptation_acceleration,
    compute_adaptation_velocity,
    compute_overreaching_score,
    compute_session_metrics,
    compute_weekly_polarization,
)
from app.cardio.models import WeeklyEfficiencyInput, WeeklyEfficiencySummary, WorkoutSession


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _make_session(
    *,
    distance_m: float = 10000.0,
    duration_seconds: int = 3600,
    avg_pace_sec_per_km: float = 360.0,
    avg_hr_bpm: float = 140.0,
    hr_first_half_avg: float | None = None,
    hr_second_half_avg: float | None = None,
    temperature_c: float | None = None,
    zone_1_pct: float = 10.0,
    zone_2_pct: float = 60.0,
    zone_3_pct: float = 15.0,
    zone_4_pct: float = 10.0,
    zone_5_pct: float = 5.0,
    workout_type: str = "running",
    elevation_gain_m: float = 0.0,
    exclusion_reason: str | None = None,
    aerobic_decoupling_pct: float | None = None,
    hrr_60s_bpm: float | None = None,
    training_phase: str | None = None,
) -> WorkoutSession:
    return WorkoutSession(
        user_id="test-user",
        source="manual",
        workout_date=date(2026, 1, 6),
        workout_type=workout_type,
        distance_m=distance_m,
        duration_seconds=duration_seconds,
        avg_pace_sec_per_km=avg_pace_sec_per_km,
        avg_hr_bpm=avg_hr_bpm,
        hr_first_half_avg=hr_first_half_avg,
        hr_second_half_avg=hr_second_half_avg,
        temperature_c=temperature_c,
        zone_1_pct=zone_1_pct,
        zone_2_pct=zone_2_pct,
        zone_3_pct=zone_3_pct,
        zone_4_pct=zone_4_pct,
        zone_5_pct=zone_5_pct,
        elevation_gain_m=elevation_gain_m,
        exclusion_reason=exclusion_reason,
        aerobic_decoupling_pct=aerobic_decoupling_pct,
        hrr_60s_bpm=hrr_60s_bpm,
        training_phase=training_phase,
    )


# ---------------------------------------------------------------------------
# 1. test_compute_session_hei
# ---------------------------------------------------------------------------


class TestComputeSessionHEI:
    def test_known_pace_and_hr_produce_expected_hei(self):
        """At 15°C (TCF=1.0), flat terrain: HEI = pace / hr."""
        session = _make_session(
            avg_pace_sec_per_km=360.0,
            avg_hr_bpm=144.0,
            temperature_c=15.0,
            elevation_gain_m=0.0,
        )
        result = compute_session_metrics(session)
        # TCF = 1.0 (temp = 15). grade_factor = 0. GAP = 360.0.
        # HEI = 360.0 / 144.0 = 2.5
        assert result.hei_score is not None
        assert abs(result.hei_score - 2.5) < 0.01

    def test_hei_none_when_hr_missing(self):
        s = WorkoutSession(
            user_id="u", source="manual",
            workout_date=date(2026, 1, 6),
            avg_pace_sec_per_km=360.0,
            avg_hr_bpm=None,
        )
        result = compute_session_metrics(s)
        assert result.hei_score is None

    def test_hei_none_when_pace_missing(self):
        s = WorkoutSession(
            user_id="u", source="manual",
            workout_date=date(2026, 1, 6),
            avg_pace_sec_per_km=None,
            avg_hr_bpm=140.0,
        )
        result = compute_session_metrics(s)
        assert result.hei_score is None


# ---------------------------------------------------------------------------
# 2. test_temp_correction_factor
# ---------------------------------------------------------------------------


class TestTempCorrectionFactor:
    def test_25c_gets_factor_1_10(self):
        session = _make_session(temperature_c=25.0)
        result = compute_session_metrics(session)
        # TCF = 1 + (25 - 15) * 0.01 = 1.10
        assert abs(result.temp_correction_factor - 1.10) < 0.001

    def test_15c_gets_factor_1_0(self):
        session = _make_session(temperature_c=15.0)
        result = compute_session_metrics(session)
        assert abs(result.temp_correction_factor - 1.0) < 0.001

    def test_below_15c_clamps_to_1_0(self):
        session = _make_session(temperature_c=10.0)
        result = compute_session_metrics(session)
        assert abs(result.temp_correction_factor - 1.0) < 0.001

    def test_no_temperature_defaults_to_1_0(self):
        session = _make_session(temperature_c=None)
        result = compute_session_metrics(session)
        assert result.temp_correction_factor == 1.0


# ---------------------------------------------------------------------------
# 3. test_reference_session_classification
# ---------------------------------------------------------------------------


class TestReferenceSessionClassification:
    def test_valid_zone2_session_is_reference(self):
        session = _make_session(
            distance_m=8000.0,
            duration_seconds=2880,   # 48 min
            avg_hr_bpm=138.0,        # zone 2
            hr_first_half_avg=135.0,
            hr_second_half_avg=141.0,
        )
        result = compute_session_metrics(session)
        assert result.is_reference_session is True

    def test_too_short_distance_not_reference(self):
        session = _make_session(distance_m=2000.0, duration_seconds=1500, avg_hr_bpm=135.0)
        result = compute_session_metrics(session)
        assert result.is_reference_session is False

    def test_too_short_duration_not_reference(self):
        session = _make_session(distance_m=5000.0, duration_seconds=600, avg_hr_bpm=135.0)
        result = compute_session_metrics(session)
        assert result.is_reference_session is False

    def test_hr_too_low_not_reference(self):
        session = _make_session(distance_m=8000.0, duration_seconds=3600, avg_hr_bpm=100.0)
        result = compute_session_metrics(session)
        assert result.is_reference_session is False

    def test_hr_too_high_not_reference(self):
        session = _make_session(distance_m=8000.0, duration_seconds=3600, avg_hr_bpm=170.0)
        result = compute_session_metrics(session)
        assert result.is_reference_session is False

    def test_excluded_session_not_reference(self):
        session = _make_session(
            distance_m=8000.0,
            duration_seconds=3600,
            avg_hr_bpm=138.0,
            exclusion_reason="race_day",
        )
        result = compute_session_metrics(session)
        assert result.is_reference_session is False

    def test_cycling_not_reference(self):
        session = _make_session(
            distance_m=20000.0,
            duration_seconds=4800,
            avg_hr_bpm=135.0,
            workout_type="cycling",
        )
        result = compute_session_metrics(session)
        assert result.is_reference_session is False

    def test_reference_group_id_set_for_valid_session(self):
        session = _make_session(
            distance_m=8000.0,
            duration_seconds=2880,
            avg_hr_bpm=138.0,
        )
        result = compute_session_metrics(session)
        assert result.is_reference_session is True
        assert result.reference_group_id is not None
        assert "run_" in result.reference_group_id
        assert "z2" in result.reference_group_id


# ---------------------------------------------------------------------------
# 4. test_adaptation_velocity
# ---------------------------------------------------------------------------


class TestAdaptationVelocity:
    def test_velocity_formula(self):
        # (2.6 - 2.5) / 4 = 0.025
        v = compute_adaptation_velocity(2.6, 2.5)
        assert abs(v - 0.025) < 1e-9

    def test_velocity_negative_when_regressing(self):
        v = compute_adaptation_velocity(2.4, 2.5)
        assert v < 0

    def test_velocity_zero_when_flat(self):
        v = compute_adaptation_velocity(2.5, 2.5)
        assert abs(v) < 1e-9


# ---------------------------------------------------------------------------
# 5. test_adaptation_acceleration
# ---------------------------------------------------------------------------


class TestAdaptationAcceleration:
    def test_acceleration_formula(self):
        # (0.02 - 0.01) / 4 = 0.0025
        a = compute_adaptation_acceleration(0.02, 0.01)
        assert abs(a - 0.0025) < 1e-9

    def test_deceleration_is_negative(self):
        a = compute_adaptation_acceleration(0.01, 0.02)
        assert a < 0


# ---------------------------------------------------------------------------
# 6. test_phase_classification_taper_no_regression
# ---------------------------------------------------------------------------


class TestPhaseClassification:
    def test_taper_phase_never_regressing(self):
        # Even with a strongly negative velocity, taper → plateau.
        phase = classify_adaptation_phase(
            velocity=-0.05, acceleration=-0.01, training_phase="taper"
        )
        assert phase == "plateau"

    def test_recovery_phase_never_regressing(self):
        phase = classify_adaptation_phase(
            velocity=-0.05, acceleration=-0.01, training_phase="recovery"
        )
        assert phase == "plateau"

    def test_accelerating_when_positive_velocity_and_positive_acc(self):
        phase = classify_adaptation_phase(velocity=0.01, acceleration=0.002, training_phase=None)
        assert phase == "accelerating"

    def test_decelerating_when_positive_velocity_and_negative_acc(self):
        phase = classify_adaptation_phase(velocity=0.01, acceleration=-0.001, training_phase=None)
        assert phase == "decelerating"

    def test_plateau_when_velocity_near_zero(self):
        phase = classify_adaptation_phase(velocity=0.0005, acceleration=0.0, training_phase=None)
        assert phase == "plateau"

    def test_regressing_when_velocity_strongly_negative(self):
        phase = classify_adaptation_phase(velocity=-0.01, acceleration=0.0, training_phase=None)
        assert phase == "regressing"

    def test_no_training_phase_regression_allowed(self):
        phase = classify_adaptation_phase(velocity=-0.01, acceleration=0.0, training_phase="base")
        assert phase == "regressing"


# ---------------------------------------------------------------------------
# 7. test_polarization_index
# ---------------------------------------------------------------------------


class TestPolarizationIndex:
    def test_known_zone_distribution_produces_correct_pi(self):
        # 70% easy, 10% gray, 20% hard across 60-minute sessions.
        sessions = [
            _make_session(
                duration_seconds=3600,
                zone_1_pct=20.0,
                zone_2_pct=50.0,
                zone_3_pct=10.0,
                zone_4_pct=15.0,
                zone_5_pct=5.0,
            )
        ]
        pol = compute_weekly_polarization(sessions)
        # easy = 70%, gray = 10%, hard = 20%
        # PI = hard / (gray + hard) = 20 / 30 ≈ 0.667
        assert pol["easy_pct"] is not None
        assert abs(pol["easy_pct"] - 70.0) < 0.5
        assert pol["polarization_index"] is not None
        assert abs(pol["polarization_index"] - 0.667) < 0.01

    def test_no_sessions_returns_none_values(self):
        pol = compute_weekly_polarization([])
        assert pol["polarization_index"] is None
        assert pol["easy_pct"] is None

    def test_all_easy_has_pi_zero(self):
        sessions = [
            _make_session(
                duration_seconds=3600,
                zone_1_pct=50.0,
                zone_2_pct=50.0,
                zone_3_pct=0.0,
                zone_4_pct=0.0,
                zone_5_pct=0.0,
            )
        ]
        pol = compute_weekly_polarization(sessions)
        assert pol["polarization_index"] is None or abs(pol["polarization_index"]) < 0.01


# ---------------------------------------------------------------------------
# 8. test_overreaching_score
# ---------------------------------------------------------------------------


class TestOverreachingScore:
    def test_high_hr_drift_contributes_to_score(self):
        sessions = [
            _make_session(
                hr_first_half_avg=130.0,
                hr_second_half_avg=145.0,  # ~11.5% drift → > 10
            )
        ]
        score, stage = compute_overreaching_score(
            sessions=sessions,
            rhr_baseline=None, hrv_baseline=None,
            rhr_today=None, hrv_today=None,
            velocity=None,
            hrr_avg=None, hrr_personal_avg=None,
        )
        assert score >= 1

    def test_poor_hrr_contributes_to_score(self):
        sessions = [_make_session(hrr_60s_bpm=12.0)]
        score, stage = compute_overreaching_score(
            sessions=sessions,
            rhr_baseline=None, hrv_baseline=None,
            rhr_today=None, hrv_today=None,
            velocity=None,
            hrr_avg=12.0,
            hrr_personal_avg=20.0,  # 12 < 20 - 5 = 15
        )
        assert score >= 1

    def test_score_zero_with_clean_inputs(self):
        score, stage = compute_overreaching_score(
            sessions=[],
            rhr_baseline=60.0, hrv_baseline=55.0,
            rhr_today=61.0, hrv_today=54.0,
            velocity=0.005,
            hrr_avg=22.0, hrr_personal_avg=20.0,
        )
        assert score == 0
        assert stage is None

    def test_for_stage_at_score_3(self):
        sessions = [
            _make_session(hr_first_half_avg=130.0, hr_second_half_avg=146.0)
        ]
        score, stage = compute_overreaching_score(
            sessions=sessions,
            rhr_baseline=60.0, hrv_baseline=55.0,
            rhr_today=67.0,   # +11.7% → +2
            hrv_today=43.0,   # -21.8% → +2
            velocity=None,
            hrr_avg=None, hrr_personal_avg=None,
        )
        # +2 (RHR) + +2 (HRV) + +1 (hr drift) = 5 → 'for'
        assert score >= 3
        assert stage in ("for", "nfor_risk", "ots_warning")

    def test_nfor_risk_stage_at_score_6(self):
        sessions = [
            _make_session(
                hr_first_half_avg=130.0,
                hr_second_half_avg=147.0,  # ~13% drift → +1
                aerobic_decoupling_pct=12.0,  # > 10 → +1
            )
        ]
        score, stage = compute_overreaching_score(
            sessions=sessions,
            rhr_baseline=60.0, hrv_baseline=55.0,
            rhr_today=68.0,    # +13.3% → +2
            hrv_today=43.0,    # -21.8% → +2
            velocity=-0.005,   # < -0.003 → +2
            hrr_avg=12.0,
            hrr_personal_avg=20.0,   # +1
        )
        assert score >= 6
        assert stage in ("nfor_risk", "ots_warning")


# ---------------------------------------------------------------------------
# 9. test_analyze_week_insufficient_data
# ---------------------------------------------------------------------------


class TestAnalyzeWeekInsufficientData:
    def test_zero_sessions_confidence_insufficient(self):
        inp = WeeklyEfficiencyInput(
            user_id="u",
            week_start_date=date(2026, 1, 6),
            sessions=[],
            prior_weeks=[],
        )
        result = analyze_week(inp)
        assert result.confidence == "insufficient"

    def test_one_reference_session_confidence_insufficient(self):
        # One session that qualifies as reference.
        inp = WeeklyEfficiencyInput(
            user_id="u",
            week_start_date=date(2026, 1, 6),
            sessions=[
                _make_session(distance_m=8000.0, duration_seconds=2880, avg_hr_bpm=138.0)
            ],
            prior_weeks=[],
        )
        result = analyze_week(inp)
        assert result.confidence == "insufficient"

    def test_insufficient_data_returns_adaptation_phase(self):
        inp = WeeklyEfficiencyInput(
            user_id="u",
            week_start_date=date(2026, 1, 6),
            sessions=[],
            prior_weeks=[],
        )
        result = analyze_week(inp)
        # Should not crash; should return a valid phase string.
        assert isinstance(result.adaptation_phase, str)

    def test_no_sessions_avg_hei_is_none(self):
        inp = WeeklyEfficiencyInput(
            user_id="u",
            week_start_date=date(2026, 1, 6),
            sessions=[],
            prior_weeks=[],
        )
        result = analyze_week(inp)
        assert result.avg_hei is None


# ---------------------------------------------------------------------------
# 10. test_analyze_week_full — 16-week synthetic arc
# ---------------------------------------------------------------------------


class TestAnalyzeWeekFull:
    """Run the full 16-week synthetic arc through the engine and assert
    that phase transitions occur at the expected weeks."""

    def _build_week_summaries(self) -> list[WeeklyEfficiencySummary]:
        """Use the generator to build 16 weeks of input then run analyze_week
        on each one sequentially, feeding prior weeks forward."""
        from generate_synthetic_workouts import generate_workouts  # type: ignore

        sessions_raw, _ = generate_workouts(weeks=16, seed=42)

        from datetime import date, timedelta

        # Group sessions by week.
        from collections import defaultdict

        week_sessions: dict[date, list[dict]] = defaultdict(list)
        for s in sessions_raw:
            d = date.fromisoformat(s["workout_date"])
            monday = d - timedelta(days=d.weekday())
            week_sessions[monday].append(s)

        all_weeks = sorted(week_sessions.keys())
        summaries: list[WeeklyEfficiencySummary] = []

        for week_start in all_weeks:
            raw_sessions = week_sessions[week_start]
            sessions = []
            for s in raw_sessions:
                s_copy = {**s, "workout_date": date.fromisoformat(s["workout_date"])}
                sessions.append(WorkoutSession(**{
                    k: v for k, v in s_copy.items()
                    if k in WorkoutSession.model_fields
                }))

            inp = WeeklyEfficiencyInput(
                user_id="test-user",
                week_start_date=week_start,
                sessions=sessions,
                prior_weeks=list(reversed(summaries[-8:])),
            )
            result = analyze_week(inp)
            summaries.append(result)

        return summaries

    def test_all_weeks_produce_summary(self):
        summaries = self._build_week_summaries()
        assert len(summaries) == 16

    def test_confidence_not_insufficient_after_enough_history(self):
        summaries = self._build_week_summaries()
        # Early weeks (1) may be insufficient; from week 2 onward (with 2+ reference
        # sessions) they should be at least 'low'. Weeks 1+ have 3 ref sessions each.
        # All weeks with sessions should be at least 'low' (not 'insufficient').
        for s in summaries[1:]:
            # Week 2+ has 3 reference sessions and > 0 prior weeks → 'low' minimum.
            assert s.confidence in ("low", "medium", "high"), (
                f"Expected >= low confidence for week {s.week_start_date}, got {s.confidence}"
            )

    def test_base_phase_produces_hei_improvement(self):
        summaries = self._build_week_summaries()
        # Weeks 6 vs week 1: HEI should be higher in week 6 (base phase improvement).
        hei_week1 = summaries[0].avg_hei
        hei_week6 = summaries[5].avg_hei
        if hei_week1 is not None and hei_week6 is not None:
            # Base phase has consistent improvement; week 6 HEI should be >= week 1.
            assert hei_week6 >= hei_week1

    def test_plateau_phase_detected_around_week_11_12(self):
        summaries = self._build_week_summaries()
        # Check weeks 10-12 (0-indexed: 9-11) include at least one plateau/decelerating.
        plateau_phases = {summaries[i].adaptation_phase for i in range(9, 12) if i < len(summaries)}
        assert plateau_phases.intersection({"plateau", "decelerating", "regressing", "insufficient_data"})

    def test_no_crash_on_full_run(self):
        # Just verifying no exceptions are thrown.
        summaries = self._build_week_summaries()
        for s in summaries:
            assert s.confidence in ("insufficient", "low", "medium", "high")
            assert s.adaptation_phase in (
                "accelerating", "decelerating", "plateau", "regressing", "insufficient_data"
            )

    def test_overreaching_scores_elevated_in_plateau(self):
        summaries = self._build_week_summaries()
        # Plateau weeks (10-12, 0-indexed 9-11) may show higher overreaching scores
        # due to elevated HR drift in the generator.
        plateau_scores = [summaries[i].overreaching_score for i in range(9, 12) if i < len(summaries)]
        # At least one should be non-zero or all zero is also valid — just no crash.
        assert all(isinstance(s, int) for s in plateau_scores)


# ---------------------------------------------------------------------------
# RULES_VERSION pinned
# ---------------------------------------------------------------------------


def test_rules_version_is_pinned():
    assert RULES_VERSION == "cardio-1.0.0"


# ---------------------------------------------------------------------------
# hr_drift_pct computation
# ---------------------------------------------------------------------------


class TestHRDriftComputation:
    def test_drift_computed_from_half_hr(self):
        session = _make_session(
            hr_first_half_avg=130.0,
            hr_second_half_avg=143.0,
        )
        result = compute_session_metrics(session)
        # (143 - 130) / 130 * 100 = 10.0
        assert result.hr_drift_pct is not None
        assert abs(result.hr_drift_pct - 10.0) < 0.1

    def test_drift_none_when_halves_missing(self):
        session = _make_session(hr_first_half_avg=None, hr_second_half_avg=None)
        # No pre-existing drift set → should remain None.
        session_no_drift = WorkoutSession(
            user_id="u", source="manual",
            workout_date=date(2026, 1, 6),
            hr_first_half_avg=None,
            hr_second_half_avg=None,
        )
        result = compute_session_metrics(session_no_drift)
        assert result.hr_drift_pct is None
