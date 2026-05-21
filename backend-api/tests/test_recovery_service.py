"""Unit tests for app.services.recovery_service.

Coverage:
  1. _percentile: 0/1/N values, p25/p50/p75
  2. _outlier_filtered: drops None + out-of-range values
  3. _baseline_snapshot: combines today + history correctly, handles None
  4. _build_engine_input: derives missing_signals from snapshot state
  5. upsert_wearable_rollups: payload shape, count returned, exception path
  6. _load_metric_history: today vs history split by metric_date
  7. source dedupe: same-day rows pick completeness, then source priority
"""

from __future__ import annotations

from datetime import date
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException

from app.recovery.models import RecoveryAnalyzerInput, MetricSnapshot
from app.schemas.recovery import WearableDailyRollup, WorkoutsSummary
from app.services.recovery_service import (
    _baseline_snapshot,
    _build_engine_input,
    _dedupe_metric_rows,
    _load_metric_history,
    _outlier_filtered,
    _percentile,
    upsert_wearable_rollups,
)


class TestPercentile:
    def test_empty(self):
        assert _percentile([], 50) is None

    def test_single_value(self):
        assert _percentile([5.0], 50) == 5.0
        assert _percentile([5.0], 25) == 5.0

    def test_median_known(self):
        assert _percentile([1, 2, 3, 4, 5], 50) == 3

    def test_p25_p75(self):
        # statistics.quantiles inclusive method returns boundaries between quartiles
        p25 = _percentile([10, 20, 30, 40, 50], 25)
        p75 = _percentile([10, 20, 30, 40, 50], 75)
        assert p25 < p75
        assert 10 <= p25 <= 30
        assert 30 <= p75 <= 50


class TestOutlierFiltered:
    def test_drops_none(self):
        assert _outlier_filtered([1, None, 2, None, 3], lo=0, hi=10) == [1, 2, 3]

    def test_drops_out_of_range_low(self):
        assert _outlier_filtered([0, 1, 2], lo=1, hi=10) == [1, 2]

    def test_drops_out_of_range_high(self):
        assert _outlier_filtered([1, 2, 99], lo=1, hi=10) == [1, 2]

    def test_keeps_boundary(self):
        # Inclusive on both ends
        assert _outlier_filtered([1, 10], lo=1, hi=10) == [1, 10]


class TestBaselineSnapshot:
    def test_today_within_range_history_full(self):
        snap = _baseline_snapshot(58, [55, 56, 57, 58, 59, 60, 61, 62], lo=30, hi=120)
        assert snap.today == 58
        assert snap.n_days == 8
        assert snap.baseline_p50 is not None
        assert snap.baseline_p25 is not None and snap.baseline_p75 is not None

    def test_today_out_of_range_becomes_none(self):
        snap = _baseline_snapshot(150, [55, 60, 65], lo=30, hi=120)
        assert snap.today is None

    def test_today_none_passes_through(self):
        snap = _baseline_snapshot(None, [55, 60, 65], lo=30, hi=120)
        assert snap.today is None
        assert snap.n_days == 3

    def test_short_history_no_iqr(self):
        snap = _baseline_snapshot(58, [60], lo=30, hi=120)
        # n=1: percentile returns the value, but IQR requires >=2 → p25/p75 None
        assert snap.baseline_p50 == 60
        assert snap.baseline_p25 is None
        assert snap.baseline_p75 is None


class TestBuildEngineInput:
    def test_missing_today_lands_in_missing_signals(self):
        today_values = {
            "sleep_hours": None,  # missing
            "resting_hr_bpm": 58,
            "hrv_sdnn_ms": 55,
            "respiration_rate": None,
            "training_load_7d": 480,
        }
        history_values = {k: [55] * 28 for k in today_values}
        history_values["sleep_hours"] = [7.5] * 28
        history_values["respiration_rate"] = []  # also missing baseline
        history_values["training_load_7d"] = [480] * 28
        history_values["resting_hr_bpm"] = [58] * 28
        history_values["hrv_sdnn_ms"] = [55] * 28

        payload = _build_engine_input(
            user_id="u1",
            as_of=date(2026, 5, 5),
            today_values=today_values,
            history_values=history_values,
            recent_state=None,
        )
        assert isinstance(payload, RecoveryAnalyzerInput)
        # sleep_hours had today=None → flagged as missing_signal
        assert "sleep_hours" in payload.missing_signals
        # respiration has today=None too
        assert "respiration_rate" in payload.missing_signals

    def test_short_baseline_flags_baseline_short(self):
        today_values = {
            "sleep_hours": 7.5,
            "resting_hr_bpm": 58,
            "hrv_sdnn_ms": 55,
            "respiration_rate": None,
            "training_load_7d": 480,
        }
        # Only 3 days of history → n_days < MIN_BASELINE_DAYS (7)
        history_values = {k: [v] * 3 for k, v in today_values.items() if v is not None}
        history_values["respiration_rate"] = []

        payload = _build_engine_input(
            user_id="u1",
            as_of=date(2026, 5, 5),
            today_values=today_values,
            history_values=history_values,
            recent_state=None,
        )
        # All signals with short baseline get flagged
        assert any("baseline_short" in code for code in payload.missing_signals)


class TestUpsertWearableRollups:
    def test_empty_rollups_returns_zero_no_call(self):
        sb = MagicMock()
        n = upsert_wearable_rollups(user_id="u1", source="apple_health", rollups=[], supabase=sb)
        assert n == 0
        sb.table.assert_not_called()

    def test_happy_path_payload_shape(self):
        chain = MagicMock()
        chain.upsert.return_value = chain
        chain.execute.return_value = MagicMock(data=[{"id": "1"}, {"id": "2"}])
        sb = MagicMock()
        sb.table.return_value = chain

        rollups = [
            WearableDailyRollup(
                metric_date=date(2026, 5, 4),
                sleep_hours=7.5,
                resting_hr_bpm=58,
                hrv_sdnn_ms=55,
                respiration_rate=None,
                training_load_7d=480,
                workouts_summary=WorkoutsSummary(count=0, total_minutes=0, intensity_proxy=0),
            ),
            WearableDailyRollup(
                metric_date=date(2026, 5, 5),
                sleep_hours=6.0,
                resting_hr_bpm=64,
                hrv_sdnn_ms=42,
                respiration_rate=16,
                training_load_7d=720,
                workouts_summary=WorkoutsSummary(count=1, total_minutes=60, intensity_proxy=50),
            ),
        ]
        n = upsert_wearable_rollups(user_id="u1", source="apple_health", rollups=rollups, supabase=sb)
        assert n == 2
        # First upsert: wearable_daily_metrics with metric conflict key
        first_call = chain.upsert.call_args_list[0]
        assert first_call[1]["on_conflict"] == "user_id,source,metric_date"
        payload = first_call[0][0]
        assert len(payload) == 2
        assert payload[0]["metric_date"] == "2026-05-04"
        assert payload[1]["sleep_hours"] == 6.0
        assert payload[1]["workouts_summary"]["count"] == 1
        # Second upsert: wearable_connections last_synced_at update
        second_call = chain.upsert.call_args_list[1]
        assert second_call[1]["on_conflict"] == "user_id,source"
        conn_payload = second_call[0][0]
        assert conn_payload["user_id"] == "u1"
        assert conn_payload["last_error"] is None

    def test_db_exception_wraps_as_internal_error(self):
        chain = MagicMock()
        chain.upsert.return_value = chain
        chain.execute.side_effect = RuntimeError("boom")
        sb = MagicMock()
        sb.table.return_value = chain

        rollups = [
            WearableDailyRollup(metric_date=date(2026, 5, 4), sleep_hours=7.5)
        ]
        with pytest.raises(HTTPException) as exc_info:
            upsert_wearable_rollups(user_id="u1", source="apple_health", rollups=rollups, supabase=sb)
        assert exc_info.value.status_code == 500


class TestLoadMetricHistory:
    def test_dedupe_prefers_more_complete_row_then_source_priority(self):
        rows = [
            {
                "metric_date": "2026-05-05",
                "source": "apple_health_export_xml",
                "sleep_hours": 7.0,
                "resting_hr_bpm": None,
                "hrv_sdnn_ms": None,
            },
            {
                "metric_date": "2026-05-05",
                "source": "garmin",
                "sleep_hours": 6.8,
                "resting_hr_bpm": 57,
                "hrv_sdnn_ms": 48,
            },
            {
                "metric_date": "2026-05-04",
                "source": "garmin",
                "sleep_hours": 6.5,
                "resting_hr_bpm": 59,
                "hrv_sdnn_ms": 46,
            },
            {
                "metric_date": "2026-05-04",
                "source": "apple_health",
                "sleep_hours": 6.6,
                "resting_hr_bpm": 60,
                "hrv_sdnn_ms": 47,
            },
        ]

        deduped = {row["metric_date"]: row for row in _dedupe_metric_rows(rows)}

        assert deduped["2026-05-05"]["source"] == "garmin"
        assert deduped["2026-05-04"]["source"] == "apple_health"

    def test_splits_today_vs_history_by_date(self):
        today = date(2026, 5, 5)
        rows = [
            {"metric_date": "2026-04-20", "sleep_hours": 7.0, "resting_hr_bpm": 56,
             "hrv_sdnn_ms": 50, "respiration_rate": None, "training_load_7d": 400},
            {"metric_date": "2026-05-04", "sleep_hours": 6.5, "resting_hr_bpm": 60,
             "hrv_sdnn_ms": 48, "respiration_rate": None, "training_load_7d": 500},
            {"metric_date": "2026-05-05", "sleep_hours": 5.5, "resting_hr_bpm": 70,
             "hrv_sdnn_ms": 38, "respiration_rate": 17, "training_load_7d": 800},
        ]
        chain = MagicMock()
        chain.select.return_value = chain
        chain.eq.return_value = chain
        chain.gte.return_value = chain
        chain.lte.return_value = chain
        chain.execute.return_value = MagicMock(data=rows)
        sb = MagicMock()
        sb.table.return_value = chain

        today_values, history_values, recent_values = _load_metric_history(
            user_id="u1", as_of=today, supabase=sb
        )
        assert today_values["sleep_hours"] == 5.5
        assert today_values["resting_hr_bpm"] == 70
        # Two history days: 2026-04-20 and 2026-05-04
        assert history_values["sleep_hours"] == [7.0, 6.5]
        assert history_values["resting_hr_bpm"] == [56, 60]
        # Recent (last 7 days, excluding today) only contains 2026-05-04;
        # 2026-04-20 is older than the 7-day cutoff.
        assert recent_values["sleep_hours"] == [6.5]
        assert recent_values["resting_hr_bpm"] == [60]
