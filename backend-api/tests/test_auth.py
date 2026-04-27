"""
Tests for app/core/auth — JWT/JWKS validation dependency.

Covers:
  1. _get_jwks: caches on first fetch, does not re-fetch on second call
  2. _get_jwks: force_refresh=True ignores cache and re-fetches
  3. _fetch_jwks: network failure raises HTTP 503 AUTH_UNAVAILABLE
  4. get_current_user_id: valid token with sub → returns user_id string
  5. get_current_user_id: valid token missing sub → raises 401 UNAUTHORIZED
  6. get_current_user_id: JWTError on attempt 0 → retries with force_refresh
  7. get_current_user_id: JWTError on both attempts → raises 401 UNAUTHORIZED
  8. Error shape — all 401 errors carry canonical {"error": {...}} body

No JWKS network calls are made — _fetch_jwks is patched throughout.
No real JWT signing — jwt.decode is patched to return controlled payloads.
"""

from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch, call

import pytest
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from jose import JWTError

import app.core.auth as auth_module
from app.core.auth import _fetch_jwks, _get_jwks, get_current_user_id

FAKE_JWKS = {"keys": [{"kty": "EC", "crv": "P-256", "kid": "test-key-1"}]}
FAKE_USER_ID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"
FAKE_TOKEN = "eyJhbGciOiJFUzI1NiIsInR5cCI6IkpXVCJ9.fake.payload"


def _credentials(token: str = FAKE_TOKEN) -> HTTPAuthorizationCredentials:
    return HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)


def _clear_jwks_cache():
    """Reset module-level JWKS cache between tests."""
    auth_module._jwks_cache = None


# ---------------------------------------------------------------------------
# _get_jwks — caching
# ---------------------------------------------------------------------------


class TestGetJwksCache:
    @pytest.mark.asyncio
    async def test_fetches_on_first_call(self):
        _clear_jwks_cache()
        with patch("app.core.auth._fetch_jwks", new_callable=AsyncMock) as mock_fetch:
            mock_fetch.return_value = FAKE_JWKS
            result = await _get_jwks()
            assert result == FAKE_JWKS
            mock_fetch.assert_called_once()

    @pytest.mark.asyncio
    async def test_returns_cached_on_second_call(self):
        _clear_jwks_cache()
        with patch("app.core.auth._fetch_jwks", new_callable=AsyncMock) as mock_fetch:
            mock_fetch.return_value = FAKE_JWKS
            await _get_jwks()
            await _get_jwks()  # second call — should use cache
            mock_fetch.assert_called_once()  # still only one network call

    @pytest.mark.asyncio
    async def test_force_refresh_bypasses_cache(self):
        _clear_jwks_cache()
        fresh_jwks = {"keys": [{"kty": "EC", "crv": "P-256", "kid": "rotated-key"}]}
        with patch("app.core.auth._fetch_jwks", new_callable=AsyncMock) as mock_fetch:
            mock_fetch.side_effect = [FAKE_JWKS, fresh_jwks]
            await _get_jwks()
            result = await _get_jwks(force_refresh=True)
            assert result == fresh_jwks
            assert mock_fetch.call_count == 2


# ---------------------------------------------------------------------------
# _fetch_jwks — network failure
# ---------------------------------------------------------------------------


class TestFetchJwks:
    @pytest.mark.asyncio
    async def test_network_failure_raises_503(self):
        with patch("app.core.auth.httpx.AsyncClient") as mock_client_cls:
            mock_client_cls.return_value.__aenter__ = AsyncMock(
                side_effect=Exception("Connection refused")
            )
            mock_client_cls.return_value.__aexit__ = AsyncMock(return_value=False)
            with pytest.raises(HTTPException) as exc_info:
                await _fetch_jwks()
            assert exc_info.value.status_code == 503
            err = exc_info.value.detail["error"]
            assert err["code"] == "AUTH_UNAVAILABLE"


# ---------------------------------------------------------------------------
# get_current_user_id — token validation
# ---------------------------------------------------------------------------


class TestGetCurrentUserId:
    @pytest.mark.asyncio
    async def test_valid_token_returns_user_id(self):
        _clear_jwks_cache()
        with patch("app.core.auth._get_jwks", new_callable=AsyncMock) as mock_jwks, \
             patch("app.core.auth.jwt.decode") as mock_decode:
            mock_jwks.return_value = FAKE_JWKS
            mock_decode.return_value = {"sub": FAKE_USER_ID, "aud": "authenticated"}
            result = await get_current_user_id(credentials=_credentials())
            assert result == FAKE_USER_ID

    @pytest.mark.asyncio
    async def test_missing_sub_raises_401(self):
        _clear_jwks_cache()
        with patch("app.core.auth._get_jwks", new_callable=AsyncMock) as mock_jwks, \
             patch("app.core.auth.jwt.decode") as mock_decode:
            mock_jwks.return_value = FAKE_JWKS
            mock_decode.return_value = {"aud": "authenticated"}  # no "sub"
            with pytest.raises(HTTPException) as exc_info:
                await get_current_user_id(credentials=_credentials())
            assert exc_info.value.status_code == 401
            err = exc_info.value.detail["error"]
            assert err["code"] == "UNAUTHORIZED"

    @pytest.mark.asyncio
    async def test_jwt_error_on_first_attempt_retries(self):
        """
        JWTError on attempt 0 should trigger a force_refresh retry.
        Success on attempt 1 → returns user_id normally.
        """
        _clear_jwks_cache()
        with patch("app.core.auth._get_jwks", new_callable=AsyncMock) as mock_jwks, \
             patch("app.core.auth.jwt.decode") as mock_decode:
            mock_jwks.return_value = FAKE_JWKS
            # Fail once, then succeed
            mock_decode.side_effect = [JWTError("bad sig"), {"sub": FAKE_USER_ID}]
            result = await get_current_user_id(credentials=_credentials())
            assert result == FAKE_USER_ID
            # _get_jwks called twice: attempt 0 (cached), attempt 1 (force_refresh)
            assert mock_jwks.call_count == 2

    @pytest.mark.asyncio
    async def test_jwt_error_on_both_attempts_raises_401(self):
        _clear_jwks_cache()
        with patch("app.core.auth._get_jwks", new_callable=AsyncMock) as mock_jwks, \
             patch("app.core.auth.jwt.decode") as mock_decode:
            mock_jwks.return_value = FAKE_JWKS
            mock_decode.side_effect = JWTError("invalid signature")
            with pytest.raises(HTTPException) as exc_info:
                await get_current_user_id(credentials=_credentials())
            assert exc_info.value.status_code == 401
            err = exc_info.value.detail["error"]
            assert err["code"] == "UNAUTHORIZED"


# ---------------------------------------------------------------------------
# Error shape contract
# ---------------------------------------------------------------------------


class TestAuthErrorShape:
    """Every 401 from get_current_user_id must carry canonical error shape."""

    @pytest.mark.asyncio
    @pytest.mark.parametrize("label,payload,side_effect", [
        ("missing_sub", {"aud": "authenticated"}, None),
        ("jwt_error", None, JWTError("bad")),
    ])
    async def test_error_shape(self, label, payload, side_effect):
        _clear_jwks_cache()
        with patch("app.core.auth._get_jwks", new_callable=AsyncMock) as mock_jwks, \
             patch("app.core.auth.jwt.decode") as mock_decode:
            mock_jwks.return_value = FAKE_JWKS
            if side_effect:
                mock_decode.side_effect = side_effect
            else:
                mock_decode.return_value = payload
            with pytest.raises(HTTPException) as exc_info:
                await get_current_user_id(credentials=_credentials())
            exc = exc_info.value
            assert exc.status_code == 401
            assert isinstance(exc.detail, dict)
            assert "error" in exc.detail
            err = exc.detail["error"]
            assert "code" in err
            assert "message" in err
            assert "details" in err
