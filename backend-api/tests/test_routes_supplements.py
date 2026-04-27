"""
Route tests for POST /v1/supplements/log.

Covers:
  1. Auth rejection — no token → 403
  2. 422 VALIDATION_ERROR — missing required field (name)
  3. 422 VALIDATION_ERROR — empty nutrient_entries (min_length=1)
  4. 422 VALIDATION_ERROR — invalid unit (must be mg|mcg|IU|g)
  5. 422 VALIDATION_ERROR — details map to field paths
  6. 409 IDEMPOTENCY_CONFLICT from service layer
  7. 409 SESSION_ALREADY_REVIEWED from service layer
  8. 403 FORBIDDEN from service layer
  9. 404 SESSION_NOT_FOUND from service layer
  10. 201 happy path — correct response shape and location
  11. 201 idempotent replay — same shape returned

Service layer (create_supplement_log) is mocked; no Supabase calls made.
"""

from __future__ import annotations

import uuid
from unittest.mock import MagicMock, patch

import pytest
from fastapi import HTTPException, status

from app.schemas.supplement import SupplementLogResponse

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

ENDPOINT = "/v1/supplements/log"
VALID_SESSION_ID = str(uuid.uuid4())
VALID_IDEMPOTENCY_KEY = str(uuid.uuid4())
VALID_LOG_ID = str(uuid.uuid4())
VALID_ENTRY_ID = str(uuid.uuid4())


def _valid_body(**overrides) -> dict:
    base = {
        "name": "Brand X Omega-3",
        "source": "ocr",
        "frequency": "daily",
        "idempotency_key": VALID_IDEMPOTENCY_KEY,
        "ocr_session_id": VALID_SESSION_ID,
        "nutrient_entries": [
            {
                "name": "Omega-3",
                "quantity": 1000.0,
                "unit": "mg",
                "catalog_id": None,
                "match_confidence": 0.9,
                "source_text": "Omega-3 1000 mg",
            }
        ],
    }
    base.update(overrides)
    return base


def _mock_response(log_id: str = VALID_LOG_ID, entry_id: str = VALID_ENTRY_ID) -> SupplementLogResponse:
    return SupplementLogResponse(
        supplement_log_id=log_id,
        nutrient_entry_ids=[entry_id],
        ocr_session_status="reviewed",
        limitations=[],
    )


def _assert_error_shape(data: dict, expected_code: str) -> None:
    assert "error" in data, f"Missing 'error' key in: {data}"
    err = data["error"]
    assert err.get("code") == expected_code, f"Expected code={expected_code!r}, got {err.get('code')!r}"
    assert "message" in err
    assert "details" in err


# ---------------------------------------------------------------------------
# Auth rejection
# ---------------------------------------------------------------------------


class TestSupplementsAuthRejection:
    def test_no_token_returns_401(self, plain_client):
        # FastAPI 0.115+ / Starlette: HTTPBearer returns 401 (not 403) for missing token.
        resp = plain_client.post(ENDPOINT, json=_valid_body())
        assert resp.status_code == 401


# ---------------------------------------------------------------------------
# Request validation (422)
# ---------------------------------------------------------------------------


class TestSupplementsRequestValidation:
    def test_missing_name_returns_422(self, auth_client):
        body = _valid_body()
        del body["name"]
        resp = auth_client.post(ENDPOINT, json=body)
        assert resp.status_code == 422
        _assert_error_shape(resp.json(), "VALIDATION_ERROR")

    def test_empty_nutrient_entries_returns_422(self, auth_client):
        resp = auth_client.post(ENDPOINT, json=_valid_body(nutrient_entries=[]))
        assert resp.status_code == 422
        _assert_error_shape(resp.json(), "VALIDATION_ERROR")

    def test_invalid_unit_returns_422(self, auth_client):
        body = _valid_body(
            nutrient_entries=[
                {
                    "name": "Vitamin C",
                    "quantity": 500.0,
                    "unit": "oz",  # not in Literal["mg","mcg","IU","g"]
                    "catalog_id": None,
                    "match_confidence": 0.9,
                    "source_text": "Vitamin C 500 oz",
                }
            ]
        )
        resp = auth_client.post(ENDPOINT, json=body)
        assert resp.status_code == 422
        _assert_error_shape(resp.json(), "VALIDATION_ERROR")

    def test_invalid_source_returns_422(self, auth_client):
        resp = auth_client.post(ENDPOINT, json=_valid_body(source="unknown"))
        assert resp.status_code == 422
        _assert_error_shape(resp.json(), "VALIDATION_ERROR")

    def test_invalid_frequency_returns_422(self, auth_client):
        resp = auth_client.post(ENDPOINT, json=_valid_body(frequency="sometimes"))
        assert resp.status_code == 422
        _assert_error_shape(resp.json(), "VALIDATION_ERROR")

    def test_validation_details_contain_field_path(self, auth_client):
        body = _valid_body()
        del body["name"]
        resp = auth_client.post(ENDPOINT, json=body)
        details = resp.json()["error"]["details"]
        assert any("name" in k for k in details)


# ---------------------------------------------------------------------------
# Service-layer error propagation
# ---------------------------------------------------------------------------


class TestSupplementsServiceErrors:
    @patch("app.api.routes.supplements.create_supplement_log")
    @patch("app.api.routes.supplements.get_supabase")
    def test_idempotency_conflict_returns_409(self, mock_supabase, mock_create, auth_client):
        mock_create.side_effect = HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"error": {"code": "IDEMPOTENCY_CONFLICT", "message": "Key reused with different body", "details": {}}},
        )
        resp = auth_client.post(ENDPOINT, json=_valid_body())
        assert resp.status_code == 409
        _assert_error_shape(resp.json(), "IDEMPOTENCY_CONFLICT")

    @patch("app.api.routes.supplements.create_supplement_log")
    @patch("app.api.routes.supplements.get_supabase")
    def test_session_already_reviewed_returns_409(self, mock_supabase, mock_create, auth_client):
        mock_create.side_effect = HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"error": {"code": "SESSION_ALREADY_REVIEWED", "message": "Session closed", "details": {}}},
        )
        resp = auth_client.post(ENDPOINT, json=_valid_body())
        assert resp.status_code == 409
        _assert_error_shape(resp.json(), "SESSION_ALREADY_REVIEWED")

    @patch("app.api.routes.supplements.create_supplement_log")
    @patch("app.api.routes.supplements.get_supabase")
    def test_forbidden_returns_403(self, mock_supabase, mock_create, auth_client):
        mock_create.side_effect = HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"error": {"code": "FORBIDDEN", "message": "Access denied", "details": {}}},
        )
        resp = auth_client.post(ENDPOINT, json=_valid_body())
        assert resp.status_code == 403
        _assert_error_shape(resp.json(), "FORBIDDEN")

    @patch("app.api.routes.supplements.create_supplement_log")
    @patch("app.api.routes.supplements.get_supabase")
    def test_session_not_found_returns_404(self, mock_supabase, mock_create, auth_client):
        mock_create.side_effect = HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Session missing", "details": {}}},
        )
        resp = auth_client.post(ENDPOINT, json=_valid_body())
        assert resp.status_code == 404
        _assert_error_shape(resp.json(), "NOT_FOUND")

    @patch("app.api.routes.supplements.create_supplement_log")
    @patch("app.api.routes.supplements.get_supabase")
    def test_not_implemented_returns_501(self, mock_supabase, mock_create, auth_client):
        """Route must return 501 when service raises NotImplementedError."""
        mock_create.side_effect = NotImplementedError
        resp = auth_client.post(ENDPOINT, json=_valid_body())
        assert resp.status_code == 501
        _assert_error_shape(resp.json(), "NOT_IMPLEMENTED")


# ---------------------------------------------------------------------------
# Happy path
# ---------------------------------------------------------------------------


class TestSupplementsHappyPath:
    @patch("app.api.routes.supplements.create_supplement_log")
    @patch("app.api.routes.supplements.get_supabase")
    def test_returns_201_with_correct_shape(self, mock_supabase, mock_create, auth_client):
        mock_create.return_value = _mock_response()
        resp = auth_client.post(ENDPOINT, json=_valid_body())
        assert resp.status_code == 201
        body = resp.json()
        assert "supplement_log_id" in body
        assert "nutrient_entry_ids" in body
        assert isinstance(body["nutrient_entry_ids"], list)
        assert len(body["nutrient_entry_ids"]) == 1
        assert body["ocr_session_status"] == "reviewed"
        assert body["limitations"] == []

    @patch("app.api.routes.supplements.create_supplement_log")
    @patch("app.api.routes.supplements.get_supabase")
    def test_idempotent_replay_returns_201(self, mock_supabase, mock_create, auth_client):
        """Second call with same idempotency_key returns 201 with original data."""
        mock_create.return_value = _mock_response()
        first = auth_client.post(ENDPOINT, json=_valid_body())
        second = auth_client.post(ENDPOINT, json=_valid_body())
        assert first.status_code == 201
        assert second.status_code == 201
        assert first.json()["supplement_log_id"] == second.json()["supplement_log_id"]

    @patch("app.api.routes.supplements.create_supplement_log")
    @patch("app.api.routes.supplements.get_supabase")
    def test_no_ocr_session_returns_none_session_status(self, mock_supabase, mock_create, auth_client):
        """Manual-entry path (no ocr_session_id) → ocr_session_status is null."""
        mock_create.return_value = SupplementLogResponse(
            supplement_log_id=VALID_LOG_ID,
            nutrient_entry_ids=[VALID_ENTRY_ID],
            ocr_session_status=None,
            limitations=[],
        )
        body = _valid_body(source="manual")
        body.pop("ocr_session_id", None)
        resp = auth_client.post(ENDPOINT, json=body)
        assert resp.status_code == 201
        assert resp.json()["ocr_session_status"] is None
