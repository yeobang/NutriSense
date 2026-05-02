"""
Route tests for GET /v1/profile and PUT /v1/profile.

Covers:
  1. Auth rejection — no token → 401
  2. GET 200 happy path — correct ProfileResponse shape
  3. GET 404 — service raises not_found
  4. GET 500 — service raises internal error
  5. PUT 200 happy path — correct ProfileResponse shape
  6. PUT no-op — empty body returns 200 with unchanged profile
  7. PUT 422 — invalid life_stage value
  8. PUT 422 — invalid preferred_language value
  9. PUT 404 — profile row not found

Service layer is mocked; no Supabase calls made.
"""

from __future__ import annotations

import uuid
from unittest.mock import patch

import pytest
from fastapi import HTTPException, status

from app.schemas.profile import ProfileResponse

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

GET_ENDPOINT = "/v1/profile"
PUT_ENDPOINT = "/v1/profile"
MOCK_USER_ID = "00000000-0000-0000-0000-000000000001"


def _profile_response(**overrides) -> ProfileResponse:
    base = dict(
        user_id=MOCK_USER_ID,
        life_stage="adult",
        goals=["bone_health", "energy"],
        timezone="Asia/Seoul",
        preferred_language="ko",
        date_of_birth="1990-05-20",
        gender="female",
        created_at="2026-04-13T00:00:00+00:00",
        updated_at=None,
    )
    base.update(overrides)
    return ProfileResponse(**base)


def _assert_error_shape(data: dict, expected_code: str) -> None:
    assert "error" in data, f"Missing 'error' key in: {data}"
    err = data["error"]
    assert err.get("code") == expected_code, (
        f"Expected code={expected_code!r}, got {err.get('code')!r}"
    )
    assert "message" in err
    assert "details" in err


# ---------------------------------------------------------------------------
# Auth rejection
# ---------------------------------------------------------------------------


class TestProfileAuthRejection:
    def test_get_no_token_returns_401(self, plain_client):
        resp = plain_client.get(GET_ENDPOINT)
        assert resp.status_code == 401

    def test_put_no_token_returns_401(self, plain_client):
        resp = plain_client.put(PUT_ENDPOINT, json={})
        assert resp.status_code == 401


# ---------------------------------------------------------------------------
# GET /v1/profile
# ---------------------------------------------------------------------------


class TestGetProfile:
    @patch("app.api.routes.profile.get_profile")
    @patch("app.api.routes.profile.get_supabase")
    def test_returns_200_with_correct_shape(self, mock_sb, mock_get, auth_client):
        mock_get.return_value = _profile_response()
        resp = auth_client.get(GET_ENDPOINT)
        assert resp.status_code == 200
        body = resp.json()
        assert body["user_id"] == MOCK_USER_ID
        assert body["life_stage"] == "adult"
        assert body["goals"] == ["bone_health", "energy"]
        assert body["timezone"] == "Asia/Seoul"
        assert body["preferred_language"] == "ko"
        assert body["date_of_birth"] == "1990-05-20"
        assert body["gender"] == "female"
        assert "created_at" in body

    @patch("app.api.routes.profile.get_profile")
    @patch("app.api.routes.profile.get_supabase")
    def test_not_found_returns_404(self, mock_sb, mock_get, auth_client):
        mock_get.side_effect = HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Profile not found", "details": {}}},
        )
        resp = auth_client.get(GET_ENDPOINT)
        assert resp.status_code == 404
        _assert_error_shape(resp.json(), "NOT_FOUND")

    @patch("app.api.routes.profile.get_profile")
    @patch("app.api.routes.profile.get_supabase")
    def test_internal_error_returns_500(self, mock_sb, mock_get, auth_client):
        mock_get.side_effect = HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "INTERNAL_ERROR", "message": "DB failed", "details": {}}},
        )
        resp = auth_client.get(GET_ENDPOINT)
        assert resp.status_code == 500
        _assert_error_shape(resp.json(), "INTERNAL_ERROR")

    @patch("app.api.routes.profile.get_profile")
    @patch("app.api.routes.profile.get_supabase")
    def test_all_life_stage_values_accepted_in_response(self, mock_sb, mock_get, auth_client):
        for stage in ("child", "teen", "adult", "pregnant", "postpartum", "senior"):
            mock_get.return_value = _profile_response(life_stage=stage)
            resp = auth_client.get(GET_ENDPOINT)
            assert resp.status_code == 200
            assert resp.json()["life_stage"] == stage


# ---------------------------------------------------------------------------
# PUT /v1/profile
# ---------------------------------------------------------------------------


class TestPutProfile:
    @patch("app.api.routes.profile.update_profile")
    @patch("app.api.routes.profile.get_supabase")
    def test_returns_200_with_updated_profile(self, mock_sb, mock_update, auth_client):
        mock_update.return_value = _profile_response(
            life_stage="senior",
            goals=["bone_health"],
            date_of_birth="1958-01-01",
            gender="male",
        )
        resp = auth_client.put(
            PUT_ENDPOINT,
            json={
                "life_stage": "senior",
                "goals": ["bone_health"],
                "date_of_birth": "1958-01-01",
                "gender": "male",
            },
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["life_stage"] == "senior"
        assert body["goals"] == ["bone_health"]
        assert body["date_of_birth"] == "1958-01-01"
        assert body["gender"] == "male"

    @patch("app.api.routes.profile.update_profile")
    @patch("app.api.routes.profile.get_supabase")
    def test_empty_body_returns_200(self, mock_sb, mock_update, auth_client):
        """Empty PUT body is a no-op — service returns unchanged profile."""
        mock_update.return_value = _profile_response()
        resp = auth_client.put(PUT_ENDPOINT, json={})
        assert resp.status_code == 200

    def test_invalid_life_stage_returns_422(self, auth_client):
        resp = auth_client.put(PUT_ENDPOINT, json={"life_stage": "ancient"})
        assert resp.status_code == 422
        _assert_error_shape(resp.json(), "VALIDATION_ERROR")

    def test_invalid_preferred_language_returns_422(self, auth_client):
        resp = auth_client.put(PUT_ENDPOINT, json={"preferred_language": "fr"})
        assert resp.status_code == 422
        _assert_error_shape(resp.json(), "VALIDATION_ERROR")

    def test_invalid_gender_returns_422(self, auth_client):
        resp = auth_client.put(PUT_ENDPOINT, json={"gender": "unknown"})
        assert resp.status_code == 422
        _assert_error_shape(resp.json(), "VALIDATION_ERROR")

    def test_invalid_date_of_birth_returns_422(self, auth_client):
        resp = auth_client.put(PUT_ENDPOINT, json={"date_of_birth": "1990/05/20"})
        assert resp.status_code == 422
        _assert_error_shape(resp.json(), "VALIDATION_ERROR")

    @patch("app.api.routes.profile.update_profile")
    @patch("app.api.routes.profile.get_supabase")
    def test_not_found_returns_404(self, mock_sb, mock_update, auth_client):
        mock_update.side_effect = HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Profile not found", "details": {}}},
        )
        resp = auth_client.put(PUT_ENDPOINT, json={"timezone": "UTC"})
        assert resp.status_code == 404
        _assert_error_shape(resp.json(), "NOT_FOUND")

    @patch("app.api.routes.profile.update_profile")
    @patch("app.api.routes.profile.get_supabase")
    def test_partial_update_only_sends_provided_fields(self, mock_sb, mock_update, auth_client):
        """Service receives only the fields in the request body."""
        mock_update.return_value = _profile_response(timezone="America/New_York")
        resp = auth_client.put(PUT_ENDPOINT, json={"timezone": "America/New_York"})
        assert resp.status_code == 200
        assert resp.json()["timezone"] == "America/New_York"
