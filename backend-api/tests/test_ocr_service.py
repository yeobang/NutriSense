"""
Tests for app/services/ocr_service.normalize_ocr_session and
app/models/ocr.OCRNormalizeRequest validation.

Covers:
  1. Request validation — UUID enforcement, URL enforcement
  2. 404 SESSION_NOT_FOUND — session row missing
  3. 403 FORBIDDEN — session belongs to a different user
  4. 409 SESSION_ALREADY_REVIEWED — raw_text already set
  5. 409 SESSION_ALREADY_REVIEWED — normalized_result already set
  6. 409 SESSION_ALREADY_REVIEWED — status='reviewed' (terminal state)
  7. 409 SESSION_ALREADY_REVIEWED — status='failed' (terminal state)
  8. Error shape — every 4xx/5xx has {"error": {"code": ..., "message": ..., "details": {}}}

Supabase + Vision API are mocked; no network calls are made.
"""

from __future__ import annotations

import uuid
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from app.models.ocr import OCRNormalizeRequest
from app.services.ocr_service import normalize_ocr_session

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

VALID_SESSION_ID = str(uuid.uuid4())
VALID_USER_ID = str(uuid.uuid4())
OTHER_USER_ID = str(uuid.uuid4())
VALID_IMAGE_URL = "https://storage.supabase.co/v1/object/sign/supplement-labels/test.jpg"


def _make_supabase_mock(session_data: dict | None) -> MagicMock:
    """Build a minimal Supabase mock that returns session_data from maybe_single().execute()."""
    mock = MagicMock()
    chain = mock.table.return_value.select.return_value.eq.return_value.maybe_single.return_value
    chain.execute.return_value = MagicMock(data=session_data)
    return mock


def _pending_session(**overrides) -> dict:
    """Default 'pending' session row, with optional field overrides."""
    base = {
        "id": VALID_SESSION_ID,
        "user_id": VALID_USER_ID,
        "status": "pending",
        "raw_text": None,
        "normalized_result": None,
    }
    base.update(overrides)
    return base


def _assert_error_shape(exc_info: pytest.ExceptionInfo, expected_code: str, expected_status: int) -> None:
    """Assert the HTTPException carries canonical error shape."""
    exc = exc_info.value
    assert exc.status_code == expected_status, f"expected HTTP {expected_status}, got {exc.status_code}"
    assert isinstance(exc.detail, dict), "error detail must be a dict"
    assert "error" in exc.detail, "detail must have 'error' key"
    err = exc.detail["error"]
    assert err.get("code") == expected_code, f"expected code={expected_code!r}, got {err.get('code')!r}"
    assert "message" in err, "error must have 'message' key"
    assert "details" in err, "error must have 'details' key"


# ---------------------------------------------------------------------------
# Section 1: OCRNormalizeRequest validation
# ---------------------------------------------------------------------------


class TestOCRNormalizeRequestValidation:
    def test_valid_request_passes(self):
        req = OCRNormalizeRequest(image_url=VALID_IMAGE_URL, ocr_session_id=VALID_SESSION_ID)
        assert req.ocr_session_id == VALID_SESSION_ID

    def test_non_uuid_session_id_raises(self):
        with pytest.raises(ValidationError) as exc_info:
            OCRNormalizeRequest(image_url=VALID_IMAGE_URL, ocr_session_id="not-a-uuid")
        assert "ocr_session_id" in str(exc_info.value) or "UUID" in str(exc_info.value)

    def test_empty_image_url_raises(self):
        with pytest.raises(ValidationError) as exc_info:
            OCRNormalizeRequest(image_url="   ", ocr_session_id=VALID_SESSION_ID)
        assert "image_url" in str(exc_info.value) or "empty" in str(exc_info.value).lower()

    def test_non_http_image_url_raises(self):
        with pytest.raises(ValidationError):
            OCRNormalizeRequest(image_url="ftp://bucket/label.jpg", ocr_session_id=VALID_SESSION_ID)

    def test_http_image_url_accepted(self):
        # localhost dev URLs may use plain http — should be accepted.
        req = OCRNormalizeRequest(image_url="http://localhost:54321/storage/v1/test.jpg", ocr_session_id=VALID_SESSION_ID)
        assert req.image_url.startswith("http://")

    def test_image_url_stripped_of_whitespace(self):
        req = OCRNormalizeRequest(
            image_url=f"  {VALID_IMAGE_URL}  ",
            ocr_session_id=VALID_SESSION_ID,
        )
        assert not req.image_url.startswith(" ")


# ---------------------------------------------------------------------------
# Section 2: normalize_ocr_session — guard paths
# ---------------------------------------------------------------------------


class TestNormalizeOcrSessionNotFound:
    @pytest.mark.asyncio
    async def test_missing_session_raises_404(self):
        supabase = _make_supabase_mock(session_data=None)
        with pytest.raises(HTTPException) as exc_info:
            await normalize_ocr_session(
                session_id=VALID_SESSION_ID,
                image_url=VALID_IMAGE_URL,
                user_id=VALID_USER_ID,
                supabase=supabase,
            )
        _assert_error_shape(exc_info, "NOT_FOUND", 404)


class TestNormalizeOcrSessionForbidden:
    @pytest.mark.asyncio
    async def test_wrong_user_raises_403(self):
        supabase = _make_supabase_mock(_pending_session(user_id=OTHER_USER_ID))
        with pytest.raises(HTTPException) as exc_info:
            await normalize_ocr_session(
                session_id=VALID_SESSION_ID,
                image_url=VALID_IMAGE_URL,
                user_id=VALID_USER_ID,  # different from session owner
                supabase=supabase,
            )
        _assert_error_shape(exc_info, "FORBIDDEN", 403)


class TestNormalizeOcrSessionAlreadyProcessed:
    @pytest.mark.asyncio
    async def test_raw_text_set_raises_409(self):
        supabase = _make_supabase_mock(_pending_session(raw_text="Vitamin C 500 mg\n"))
        with pytest.raises(HTTPException) as exc_info:
            await normalize_ocr_session(
                session_id=VALID_SESSION_ID,
                image_url=VALID_IMAGE_URL,
                user_id=VALID_USER_ID,
                supabase=supabase,
            )
        _assert_error_shape(exc_info, "SESSION_ALREADY_REVIEWED", 409)

    @pytest.mark.asyncio
    async def test_normalized_result_set_raises_409(self):
        supabase = _make_supabase_mock(
            _pending_session(normalized_result={"ingredients": [], "overall_confidence": 0.9})
        )
        with pytest.raises(HTTPException) as exc_info:
            await normalize_ocr_session(
                session_id=VALID_SESSION_ID,
                image_url=VALID_IMAGE_URL,
                user_id=VALID_USER_ID,
                supabase=supabase,
            )
        _assert_error_shape(exc_info, "SESSION_ALREADY_REVIEWED", 409)

    @pytest.mark.asyncio
    async def test_status_reviewed_raises_409(self):
        """Terminal status='reviewed' blocks reprocessing even if raw_text is None."""
        supabase = _make_supabase_mock(_pending_session(status="reviewed", raw_text=None))
        with pytest.raises(HTTPException) as exc_info:
            await normalize_ocr_session(
                session_id=VALID_SESSION_ID,
                image_url=VALID_IMAGE_URL,
                user_id=VALID_USER_ID,
                supabase=supabase,
            )
        _assert_error_shape(exc_info, "SESSION_ALREADY_REVIEWED", 409)

    @pytest.mark.asyncio
    async def test_status_failed_raises_409(self):
        """Terminal status='failed' blocks reprocessing — caller must create a new session."""
        supabase = _make_supabase_mock(_pending_session(status="failed", raw_text=None))
        with pytest.raises(HTTPException) as exc_info:
            await normalize_ocr_session(
                session_id=VALID_SESSION_ID,
                image_url=VALID_IMAGE_URL,
                user_id=VALID_USER_ID,
                supabase=supabase,
            )
        _assert_error_shape(exc_info, "SESSION_ALREADY_REVIEWED", 409)


# ---------------------------------------------------------------------------
# Section 3: Error shape contract
# ---------------------------------------------------------------------------


class TestErrorShapeContract:
    """
    Every error raised by normalize_ocr_session must carry:
      {"error": {"code": str, "message": str, "details": dict}}

    This mirrors the mobile client contract in docs/product/api-contracts.md.
    """

    def _all_error_cases(self):
        return [
            ("not_found", _make_supabase_mock(None), VALID_USER_ID, "NOT_FOUND", 404),
            ("forbidden", _make_supabase_mock(_pending_session(user_id=OTHER_USER_ID)), VALID_USER_ID, "FORBIDDEN", 403),
            ("conflict_raw", _make_supabase_mock(_pending_session(raw_text="x")), VALID_USER_ID, "SESSION_ALREADY_REVIEWED", 409),
            ("conflict_status", _make_supabase_mock(_pending_session(status="reviewed")), VALID_USER_ID, "SESSION_ALREADY_REVIEWED", 409),
        ]

    @pytest.mark.asyncio
    @pytest.mark.parametrize("label,supabase,user_id,code,http_status", [
        ("not_found", _make_supabase_mock(None), VALID_USER_ID, "NOT_FOUND", 404),
        ("forbidden", _make_supabase_mock(_pending_session(user_id=OTHER_USER_ID)), VALID_USER_ID, "FORBIDDEN", 403),
        ("conflict_raw", _make_supabase_mock(_pending_session(raw_text="x")), VALID_USER_ID, "SESSION_ALREADY_REVIEWED", 409),
        ("conflict_status_reviewed", _make_supabase_mock(_pending_session(status="reviewed")), VALID_USER_ID, "SESSION_ALREADY_REVIEWED", 409),
        ("conflict_status_failed", _make_supabase_mock(_pending_session(status="failed")), VALID_USER_ID, "SESSION_ALREADY_REVIEWED", 409),
    ])
    async def test_error_shape(self, label, supabase, user_id, code, http_status):
        with pytest.raises(HTTPException) as exc_info:
            await normalize_ocr_session(
                session_id=VALID_SESSION_ID,
                image_url=VALID_IMAGE_URL,
                user_id=user_id,
                supabase=supabase,
            )
        _assert_error_shape(exc_info, code, http_status)
