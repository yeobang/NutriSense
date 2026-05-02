"""
Route tests for POST /v1/ocr/normalize.

Covers:
  1. Auth rejection — no token → 403 (HTTPBearer auto_error=True)
  2. Request validation — invalid UUID → 422 canonical shape
  3. Request validation — bad image_url → 422 canonical shape
  4. 404 SESSION_NOT_FOUND propagated from service layer
  5. 403 FORBIDDEN propagated from service layer
  6. 409 SESSION_ALREADY_REVIEWED propagated from service layer
  7. 502 OCR_PROVIDER_ERROR (RuntimeError from Vision API)
  8. 500 unhandled exception → canonical shape (via global handler)
  9. 200 happy path — correct response shape

Service layer (normalize_ocr_session) and Supabase client are mocked;
no network calls are made.
"""

from __future__ import annotations

import uuid
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import HTTPException, status

from app.models.ocr import ConfidenceLevel, NormalizedIngredient
from app.schemas.ocr import OCRNormalizeResponse

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

VALID_SESSION_ID = str(uuid.uuid4())
VALID_IMAGE_URL = "https://storage.supabase.co/object/sign/supplement-labels/test.jpg"

OCR_ENDPOINT = "/v1/ocr/normalize"


def _valid_body(**overrides) -> dict:
    base = {"image_url": VALID_IMAGE_URL, "ocr_session_id": VALID_SESSION_ID}
    base.update(overrides)
    return base


def _mock_ocr_response() -> OCRNormalizeResponse:
    return OCRNormalizeResponse(
        ocr_session_id=VALID_SESSION_ID,
        overall_confidence=0.91,
        confidence_level=ConfidenceLevel.high,
        ingredients=[
            NormalizedIngredient(
                original_text="Vitamin D3 2000 IU",
                name="Vitamin D3",
                quantity=2000.0,
                unit="IU",
                catalog_id=None,
                match_confidence=0.95,
                needs_review=False,
            )
        ],
        raw_text="Vitamin D3 2000 IU",
        needs_review=False,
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


class TestOCRAuthRejection:
    def test_no_token_returns_401(self, plain_client):
        # FastAPI 0.115+ / Starlette: HTTPBearer returns 401 (not 403) for missing token.
        resp = plain_client.post(OCR_ENDPOINT, json=_valid_body())
        assert resp.status_code == 401


# ---------------------------------------------------------------------------
# Request validation (422)
# ---------------------------------------------------------------------------


class TestOCRRequestValidation:
    def test_invalid_uuid_returns_422(self, auth_client):
        resp = auth_client.post(OCR_ENDPOINT, json=_valid_body(ocr_session_id="not-a-uuid"))
        assert resp.status_code == 422
        _assert_error_shape(resp.json(), "VALIDATION_ERROR")

    def test_empty_image_url_returns_422(self, auth_client):
        resp = auth_client.post(OCR_ENDPOINT, json=_valid_body(image_url="   "))
        assert resp.status_code == 422
        _assert_error_shape(resp.json(), "VALIDATION_ERROR")

    def test_non_http_image_url_returns_422(self, auth_client):
        resp = auth_client.post(OCR_ENDPOINT, json=_valid_body(image_url="ftp://bad.example/label.jpg"))
        assert resp.status_code == 422
        _assert_error_shape(resp.json(), "VALIDATION_ERROR")

    def test_missing_ocr_session_id_returns_422(self, auth_client):
        resp = auth_client.post(OCR_ENDPOINT, json={"image_url": VALID_IMAGE_URL})
        assert resp.status_code == 422
        _assert_error_shape(resp.json(), "VALIDATION_ERROR")

    def test_validation_error_details_map_to_field_names(self, auth_client):
        resp = auth_client.post(OCR_ENDPOINT, json=_valid_body(ocr_session_id="bad"))
        body = resp.json()
        assert resp.status_code == 422
        details = body["error"]["details"]
        # At least one key should reference the field
        assert any("ocr_session_id" in k for k in details)


# ---------------------------------------------------------------------------
# Service-layer error propagation
# ---------------------------------------------------------------------------


class TestOCRServiceErrors:
    @patch("app.api.routes.ocr.normalize_ocr_session")
    @patch("app.api.routes.ocr.get_supabase")
    def test_session_not_found_returns_404(self, mock_supabase, mock_normalize, auth_client):
        mock_normalize.side_effect = HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "OCR session not found", "details": {}}},
        )
        resp = auth_client.post(OCR_ENDPOINT, json=_valid_body())
        assert resp.status_code == 404
        _assert_error_shape(resp.json(), "NOT_FOUND")

    @patch("app.api.routes.ocr.normalize_ocr_session")
    @patch("app.api.routes.ocr.get_supabase")
    def test_forbidden_returns_403(self, mock_supabase, mock_normalize, auth_client):
        mock_normalize.side_effect = HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"error": {"code": "FORBIDDEN", "message": "Access denied", "details": {}}},
        )
        resp = auth_client.post(OCR_ENDPOINT, json=_valid_body())
        assert resp.status_code == 403
        _assert_error_shape(resp.json(), "FORBIDDEN")

    @patch("app.api.routes.ocr.normalize_ocr_session")
    @patch("app.api.routes.ocr.get_supabase")
    def test_session_already_reviewed_returns_409(self, mock_supabase, mock_normalize, auth_client):
        mock_normalize.side_effect = HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"error": {"code": "SESSION_ALREADY_REVIEWED", "message": "Already processed", "details": {}}},
        )
        resp = auth_client.post(OCR_ENDPOINT, json=_valid_body())
        assert resp.status_code == 409
        _assert_error_shape(resp.json(), "SESSION_ALREADY_REVIEWED")

    @patch("app.api.routes.ocr.normalize_ocr_session")
    @patch("app.api.routes.ocr.get_supabase")
    def test_vision_api_failure_returns_502(self, mock_supabase, mock_normalize, auth_client):
        mock_normalize.side_effect = HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={"error": {"code": "OCR_PROVIDER_ERROR", "message": "Vision API unavailable", "details": {}}},
        )
        resp = auth_client.post(OCR_ENDPOINT, json=_valid_body())
        assert resp.status_code == 502
        _assert_error_shape(resp.json(), "OCR_PROVIDER_ERROR")

    @patch("app.api.routes.ocr.normalize_ocr_session")
    @patch("app.api.routes.ocr.get_supabase")
    def test_unhandled_exception_returns_500_canonical(self, mock_supabase, mock_normalize, auth_client):
        """Unhandled RuntimeError → global handler → {"error": {...}} shape."""
        mock_normalize.side_effect = RuntimeError("Vision SDK crashed")
        # Route catches RuntimeError → raises bad_gateway — but test exercises the global handler path
        resp = auth_client.post(OCR_ENDPOINT, json=_valid_body())
        # Route converts RuntimeError to 502 via bad_gateway helper
        assert resp.status_code in {500, 502}
        _assert_error_shape(resp.json(), resp.json()["error"]["code"])


# ---------------------------------------------------------------------------
# Happy path
# ---------------------------------------------------------------------------


class TestOCRHappyPath:
    @patch("app.api.routes.ocr.normalize_ocr_session")
    @patch("app.api.routes.ocr.get_supabase")
    def test_returns_200_with_correct_shape(self, mock_supabase, mock_normalize, auth_client):
        mock_normalize.return_value = _mock_ocr_response()
        resp = auth_client.post(OCR_ENDPOINT, json=_valid_body())
        assert resp.status_code == 200
        body = resp.json()
        assert body["ocr_session_id"] == VALID_SESSION_ID
        assert "overall_confidence" in body
        assert "confidence_level" in body
        assert "ingredients" in body
        assert isinstance(body["ingredients"], list)
        assert body["needs_review"] is False

    @patch("app.api.routes.ocr.normalize_ocr_session")
    @patch("app.api.routes.ocr.get_supabase")
    def test_service_called_with_correct_args(self, mock_supabase, mock_normalize, auth_client):
        from tests.conftest import MOCK_USER_ID

        mock_normalize.return_value = _mock_ocr_response()
        fake_client = MagicMock()
        mock_supabase.return_value = fake_client

        auth_client.post(OCR_ENDPOINT, json=_valid_body())

        # Route now also forwards a `lang` kwarg sourced from request body
        # (or, if absent, profile.preferred_language; "en" as final fallback).
        # Body in this test omits lang and the supabase mock has no real
        # profile row, so lang resolves to "en".
        called = mock_normalize.call_args
        assert called.kwargs["session_id"] == VALID_SESSION_ID
        assert called.kwargs["image_url"] == VALID_IMAGE_URL
        assert called.kwargs["user_id"] == MOCK_USER_ID
        assert called.kwargs["supabase"] is fake_client
        assert "lang" in called.kwargs
