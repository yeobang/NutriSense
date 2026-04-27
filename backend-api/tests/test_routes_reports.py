"""
Route tests for POST /v1/reports/{analysis_run_id} and
                 GET  /v1/reports/{analysis_run_id}.

Covers:
  1. Auth rejection — no token → 401 (both routes)
  2. POST 201 — happy path, correct CreateReportResponse shape
  3. POST idempotent — second call returns existing report_id
  4. POST 404 — analysis_run_id not found
  5. POST 403 — run belongs to another user
  6. POST 422 — analysis_run not yet completed
  7. GET 200 — happy path, correct ConsultationReportResponse shape
  8. GET 404 — no report exists for this run
  9. GET 403 — report belongs to another user
  10. GET report_snapshot shape — all top-level keys present
  11. GET share_token null by default

Service layer is mocked; no Supabase calls made.
"""

from __future__ import annotations

import uuid
from unittest.mock import patch

import pytest
from fastapi import HTTPException, status

from app.schemas.report import ConsultationReportResponse, CreateReportResponse

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

RUN_ID = str(uuid.uuid4())
REPORT_ID = str(uuid.uuid4())
MOCK_USER_ID = "00000000-0000-0000-0000-000000000001"

POST_ENDPOINT = f"/v1/reports/{RUN_ID}"
GET_ENDPOINT = f"/v1/reports/{RUN_ID}"


def _create_response(**overrides) -> CreateReportResponse:
    base = dict(
        report_id=REPORT_ID,
        analysis_run_id=RUN_ID,
        created_at="2026-04-13T12:00:00+00:00",
    )
    base.update(overrides)
    return CreateReportResponse(**base)


def _full_response(**overrides) -> ConsultationReportResponse:
    base = dict(
        report_id=REPORT_ID,
        analysis_run_id=RUN_ID,
        life_stage_at_report="adult",
        report_snapshot={
            "snapshot_version": "1",
            "generated_at": "2026-04-13T12:00:00+00:00",
            "rules_version": "1.0.0",
            "life_stage": "adult",
            "overall_status": "on_track",
            "summary_counts": {"reduce": 0, "keep": 1, "consider_adding": 0, "unclassified": 0},
            "summary_display": {"headline_key": "analysis.summary.on_track", "body_key": "...", "body_params": {}},
            "classifications": [],
            "interaction_warnings": [],
            "cost_insights": [],
            "key_findings": [],
            "discussion_points": [],
        },
        share_token=None,
        share_token_expires_at=None,
        created_at="2026-04-13T12:00:00+00:00",
    )
    base.update(overrides)
    return ConsultationReportResponse(**base)


def _assert_error_shape(data: dict, expected_code: str) -> None:
    assert "error" in data
    err = data["error"]
    assert err.get("code") == expected_code
    assert "message" in err
    assert "details" in err


# ---------------------------------------------------------------------------
# Auth rejection
# ---------------------------------------------------------------------------


class TestReportsAuthRejection:
    def test_post_no_token_returns_401(self, plain_client):
        resp = plain_client.post(POST_ENDPOINT)
        assert resp.status_code == 401

    def test_get_no_token_returns_401(self, plain_client):
        resp = plain_client.get(GET_ENDPOINT)
        assert resp.status_code == 401


# ---------------------------------------------------------------------------
# POST /v1/reports/{analysis_run_id}
# ---------------------------------------------------------------------------


class TestCreateReport:
    @patch("app.api.routes.reports.create_consultation_report")
    @patch("app.api.routes.reports.get_supabase")
    def test_returns_201_with_correct_shape(self, mock_sb, mock_create, auth_client):
        mock_create.return_value = _create_response()
        resp = auth_client.post(POST_ENDPOINT)
        assert resp.status_code == 201
        body = resp.json()
        assert "report_id" in body
        assert "analysis_run_id" in body
        assert "created_at" in body
        assert body["analysis_run_id"] == RUN_ID

    @patch("app.api.routes.reports.create_consultation_report")
    @patch("app.api.routes.reports.get_supabase")
    def test_idempotent_call_returns_same_report_id(self, mock_sb, mock_create, auth_client):
        """POST is idempotent — same analysis_run_id returns same report_id."""
        mock_create.return_value = _create_response()
        first = auth_client.post(POST_ENDPOINT)
        second = auth_client.post(POST_ENDPOINT)
        assert first.status_code == 201
        assert second.status_code == 201
        assert first.json()["report_id"] == second.json()["report_id"]

    @patch("app.api.routes.reports.create_consultation_report")
    @patch("app.api.routes.reports.get_supabase")
    def test_not_found_returns_404(self, mock_sb, mock_create, auth_client):
        mock_create.side_effect = HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Analysis run not found", "details": {}}},
        )
        resp = auth_client.post(POST_ENDPOINT)
        assert resp.status_code == 404
        _assert_error_shape(resp.json(), "NOT_FOUND")

    @patch("app.api.routes.reports.create_consultation_report")
    @patch("app.api.routes.reports.get_supabase")
    def test_forbidden_returns_403(self, mock_sb, mock_create, auth_client):
        mock_create.side_effect = HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"error": {"code": "FORBIDDEN", "message": "Access denied", "details": {}}},
        )
        resp = auth_client.post(POST_ENDPOINT)
        assert resp.status_code == 403
        _assert_error_shape(resp.json(), "FORBIDDEN")

    @patch("app.api.routes.reports.create_consultation_report")
    @patch("app.api.routes.reports.get_supabase")
    def test_analysis_not_completed_returns_422(self, mock_sb, mock_create, auth_client):
        mock_create.side_effect = HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "error": {
                    "code": "ANALYSIS_NOT_COMPLETED",
                    "message": "Cannot generate a report until the analysis run is completed.",
                    "details": {},
                }
            },
        )
        resp = auth_client.post(POST_ENDPOINT)
        assert resp.status_code == 422
        _assert_error_shape(resp.json(), "ANALYSIS_NOT_COMPLETED")


# ---------------------------------------------------------------------------
# GET /v1/reports/{analysis_run_id}
# ---------------------------------------------------------------------------


class TestGetReport:
    @patch("app.api.routes.reports.get_consultation_report")
    @patch("app.api.routes.reports.get_supabase")
    def test_returns_200_with_full_shape(self, mock_sb, mock_get, auth_client):
        mock_get.return_value = _full_response()
        resp = auth_client.get(GET_ENDPOINT)
        assert resp.status_code == 200
        body = resp.json()
        assert "report_id" in body
        assert "analysis_run_id" in body
        assert "report_snapshot" in body
        assert "share_token" in body
        assert "created_at" in body

    @patch("app.api.routes.reports.get_consultation_report")
    @patch("app.api.routes.reports.get_supabase")
    def test_share_token_null_by_default(self, mock_sb, mock_get, auth_client):
        mock_get.return_value = _full_response(share_token=None, share_token_expires_at=None)
        resp = auth_client.get(GET_ENDPOINT)
        assert resp.json()["share_token"] is None
        assert resp.json()["share_token_expires_at"] is None

    @patch("app.api.routes.reports.get_consultation_report")
    @patch("app.api.routes.reports.get_supabase")
    def test_snapshot_has_required_keys(self, mock_sb, mock_get, auth_client):
        mock_get.return_value = _full_response()
        resp = auth_client.get(GET_ENDPOINT)
        snapshot = resp.json()["report_snapshot"]
        for key in (
            "generated_at", "rules_version", "life_stage", "overall_status",
            "summary_counts", "summary_display", "classifications",
            "interaction_warnings", "cost_insights",
            "key_findings", "discussion_points",
        ):
            assert key in snapshot, f"report_snapshot missing key: {key}"

    @patch("app.api.routes.reports.get_consultation_report")
    @patch("app.api.routes.reports.get_supabase")
    def test_not_found_returns_404(self, mock_sb, mock_get, auth_client):
        mock_get.side_effect = HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Consultation report not found", "details": {}}},
        )
        resp = auth_client.get(GET_ENDPOINT)
        assert resp.status_code == 404
        _assert_error_shape(resp.json(), "NOT_FOUND")

    @patch("app.api.routes.reports.get_consultation_report")
    @patch("app.api.routes.reports.get_supabase")
    def test_forbidden_returns_403(self, mock_sb, mock_get, auth_client):
        mock_get.side_effect = HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"error": {"code": "FORBIDDEN", "message": "Access denied", "details": {}}},
        )
        resp = auth_client.get(GET_ENDPOINT)
        assert resp.status_code == 403
        _assert_error_shape(resp.json(), "FORBIDDEN")
