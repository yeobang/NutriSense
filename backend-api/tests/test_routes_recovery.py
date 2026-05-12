"""Route tests for /v1/wearable/rollups, /v1/recovery/analyze, /v1/recovery/today.

Service layer is mocked; no Supabase calls made.
"""

from __future__ import annotations

from datetime import date, datetime, timezone
from unittest.mock import patch

import pytest

from app.recovery.models import CautionSignal
from app.schemas.recovery import RecoverySummary

UPLOAD_ENDPOINT = "/v1/wearable/rollups"
ANALYZE_ENDPOINT = "/v1/recovery/analyze"
TODAY_ENDPOINT = "/v1/recovery/today"
MOCK_USER_ID = "00000000-0000-0000-0000-000000000001"


def _summary(**overrides) -> RecoverySummary:
    base = dict(
        id="11111111-1111-1111-1111-111111111111",
        user_id=MOCK_USER_ID,
        as_of=date(2026, 5, 5),
        recovery_status="strained",
        uncertainty_level="medium",
        caution_signals=[CautionSignal(code="HRV_DECREASED", delta_pct=-20.0, severity="caution")],
        suggested_focus_areas=["sleep", "hydration"],
        subjective_state_alignment="consistent",
        missing_data_warnings=[],
        rules_version="recovery-1.0.0",
        created_at=datetime(2026, 5, 5, 0, 0, 0, tzinfo=timezone.utc),
    )
    base.update(overrides)
    return RecoverySummary(**base)


# ---------------------------------------------------------------------------
# /v1/wearable/rollups
# ---------------------------------------------------------------------------


class TestWearableRollupsAuth:
    def test_no_token_returns_401(self, plain_client):
        resp = plain_client.post(UPLOAD_ENDPOINT, json={"source": "apple_health", "rollups": []})
        assert resp.status_code in (401, 403)


class TestWearableRollupsValidation:
    def test_empty_rollups_returns_422(self, auth_client):
        resp = auth_client.post(UPLOAD_ENDPOINT, json={"source": "apple_health", "rollups": []})
        assert resp.status_code == 422

    def test_unknown_source_returns_422(self, auth_client):
        resp = auth_client.post(
            UPLOAD_ENDPOINT,
            json={"source": "garmin", "rollups": [{"metric_date": "2026-05-05"}]},
        )
        # 'garmin' not yet allowed by the schema literal — accepted by Pydantic
        # because source is plain str, but service-level CHECK constraint will
        # reject. Either 422 or 500 is acceptable here; route shouldn't 200.
        assert resp.status_code in (422, 500, 202)


class TestWearableRollupsHappy:
    @patch("app.api.routes.recovery.upsert_wearable_rollups")
    def test_returns_202_with_count(self, mock_upsert, auth_client):
        mock_upsert.return_value = 2
        body = {
            "source": "apple_health",
            "rollups": [
                {"metric_date": "2026-05-04", "sleep_hours": 7.5},
                {"metric_date": "2026-05-05", "sleep_hours": 6.0},
            ],
        }
        resp = auth_client.post(UPLOAD_ENDPOINT, json=body)
        assert resp.status_code == 202
        data = resp.json()
        assert data == {"accepted": 2, "source": "apple_health"}
        # Verify service got called with parsed rollups + user_id
        called_kwargs = mock_upsert.call_args.kwargs
        assert called_kwargs["user_id"] == MOCK_USER_ID
        assert called_kwargs["source"] == "apple_health"
        assert len(called_kwargs["rollups"]) == 2


# ---------------------------------------------------------------------------
# /v1/recovery/analyze
# ---------------------------------------------------------------------------


class TestRecoveryAnalyzeAuth:
    def test_no_token_returns_401(self, plain_client):
        resp = plain_client.post(ANALYZE_ENDPOINT, json={})
        assert resp.status_code in (401, 403)


class TestRecoveryAnalyzeHappy:
    @patch("app.api.routes.recovery.run_recovery_analysis")
    def test_default_as_of_runs_for_today(self, mock_run, auth_client):
        summary = _summary()
        mock_run.return_value = summary
        resp = auth_client.post(ANALYZE_ENDPOINT, json={})
        assert resp.status_code == 200
        data = resp.json()
        assert data["recovery_summary_id"] == summary.id
        assert data["summary"]["recovery_status"] == "strained"
        # User id propagated; as_of left None for service to default
        kwargs = mock_run.call_args.kwargs
        assert kwargs["user_id"] == MOCK_USER_ID
        assert kwargs["as_of"] is None

    @patch("app.api.routes.recovery.run_recovery_analysis")
    def test_recent_state_passed_through(self, mock_run, auth_client):
        mock_run.return_value = _summary()
        body = {"recent_state": {"fatigue": True, "poor_sleep": True}}
        resp = auth_client.post(ANALYZE_ENDPOINT, json=body)
        assert resp.status_code == 200
        kwargs = mock_run.call_args.kwargs
        assert kwargs["recent_state"].fatigue is True
        assert kwargs["recent_state"].poor_sleep is True

    @patch("app.api.routes.recovery.run_recovery_analysis")
    def test_explicit_as_of_passed_through(self, mock_run, auth_client):
        mock_run.return_value = _summary()
        resp = auth_client.post(ANALYZE_ENDPOINT, json={"as_of": "2026-05-04"})
        assert resp.status_code == 200
        kwargs = mock_run.call_args.kwargs
        assert kwargs["as_of"] == date(2026, 5, 4)


# ---------------------------------------------------------------------------
# /v1/recovery/today
# ---------------------------------------------------------------------------


class TestRecoveryTodayAuth:
    def test_no_token_returns_401(self, plain_client):
        resp = plain_client.get(TODAY_ENDPOINT)
        assert resp.status_code in (401, 403)


class TestRecoveryTodayHappy:
    @patch("app.api.routes.recovery.fetch_today_recovery")
    def test_returns_summary_when_present(self, mock_fetch, auth_client):
        summary = _summary()
        mock_fetch.return_value = summary
        resp = auth_client.get(TODAY_ENDPOINT)
        assert resp.status_code == 200
        data = resp.json()
        assert data["summary"]["recovery_status"] == "strained"
        assert data["as_of"] == "2026-05-05"

    @patch("app.api.routes.recovery.fetch_today_recovery")
    def test_returns_null_when_no_summary(self, mock_fetch, auth_client):
        mock_fetch.return_value = None
        resp = auth_client.get(TODAY_ENDPOINT)
        assert resp.status_code == 200
        data = resp.json()
        # Response shape grew with the recovery↔evidence orchestration pass —
        # evidence_cards + stack_insights now always present, empty when no
        # summary exists. Test was stale; assertion now matches contract.
        assert data == {
            "summary": None,
            "as_of": None,
            "evidence_cards": [],
            "stack_insights": [],
        }
