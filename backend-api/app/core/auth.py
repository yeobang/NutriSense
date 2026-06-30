"""
JWT authentication dependency for FastAPI routes.

Supabase issues JWTs signed with an ES256 (ECDSA P-256) key pair.
The mobile app sends these as Bearer tokens in the Authorization header.

This dependency:
  1. Extracts the Bearer token from the Authorization header
  2. Fetches the JWKS (public keys) from Supabase on first use, then caches them
  3. Validates the JWT signature using ES256
  4. Rejects anon tokens (audience != 'authenticated')
  5. Returns the user's UUID (sub claim) for use in service calls

JWKS endpoint: {SUPABASE_URL}/auth/v1/.well-known/jwks.json
Key rotation: if validation fails with cached keys, JWKS are re-fetched once.

SECURITY NOTES:
  - No secret is needed — validation uses the public key from JWKS.
  - Tokens signed with the anon key carry role='anon' — these are rejected.
  - Only tokens with audience='authenticated' are accepted for all /v1/ routes.
  - The service_role key is never involved in token validation.
"""

from __future__ import annotations

import logging
from typing import Annotated

import httpx
from fastapi import Depends, HTTPException, Security, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt

from app.config import settings

logger = logging.getLogger(__name__)

# auto_error=False so we can raise 401 ourselves on missing token instead of
# Starlette's default 403. The mobile client treats 401 as "session expired,
# bounce to login" and 403 as "session is fine but permission denied".
_bearer_scheme = HTTPBearer(auto_error=False)

# ---------------------------------------------------------------------------
# JWKS cache — fetched from Supabase on first request, re-fetched on key miss.
# ---------------------------------------------------------------------------
_jwks_cache: dict | None = None


def _jwks_url() -> str:
    # Defensive .strip(): a SUPABASE_URL secret set with a trailing newline (a
    # real incident — broke JWKS fetch with httpx InvalidURL '\n', causing every
    # authed request to 503) must not corrupt the URL. Trailing slash also
    # tolerated so we never emit a double slash.
    base = settings.supabase_url.strip().rstrip("/")
    return f"{base}/auth/v1/.well-known/jwks.json"


async def _fetch_jwks() -> dict:
    """Fetch JWKS from Supabase. Raises HTTPException on network failure."""
    url = _jwks_url()
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(url)
            resp.raise_for_status()
            return resp.json()
    except Exception as exc:
        logger.error("Failed to fetch JWKS from %s: %s", url, exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "error": {
                    "code": "AUTH_UNAVAILABLE",
                    "message": "Could not reach authentication service",
                    "details": {},
                }
            },
        )


async def _get_jwks(*, force_refresh: bool = False) -> dict:
    global _jwks_cache
    if _jwks_cache is None or force_refresh:
        _jwks_cache = await _fetch_jwks()
    return _jwks_cache


# ---------------------------------------------------------------------------
# Dependency
# ---------------------------------------------------------------------------


async def get_current_user_id(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Security(_bearer_scheme)],
) -> str:
    """
    FastAPI dependency — validates the Supabase JWT and returns the user's UUID.

    Inject via:
        user_id: CurrentUserId

    Raises:
        401  UNAUTHORIZED    — missing, invalid, or expired token
        503  AUTH_UNAVAILABLE — JWKS endpoint unreachable
    """
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "error": {
                    "code": "UNAUTHORIZED",
                    "message": "Missing Authorization Bearer token",
                    "details": {},
                }
            },
        )
    token = credentials.credentials

    # Try with cached JWKS first; if signature verification fails (e.g. key
    # rotation), re-fetch once and retry before giving up.
    for attempt in range(2):
        jwks = await _get_jwks(force_refresh=(attempt == 1))
        try:
            payload = jwt.decode(
                token,
                jwks,
                algorithms=["ES256"],
                audience="authenticated",
                options={"verify_at_hash": False},
            )
            break  # success
        except JWTError as exc:
            if attempt == 0:
                # Could be a key rotation — retry with fresh JWKS
                logger.debug("JWT validation failed on cached JWKS, retrying: %s", exc)
                continue
            logger.warning("JWT validation failed: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={
                    "error": {
                        "code": "UNAUTHORIZED",
                        "message": "Invalid or expired token",
                        "details": {},
                    }
                },
            )

    user_id: str | None = payload.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "error": {
                    "code": "UNAUTHORIZED",
                    "message": "Token is missing the subject (user ID) claim",
                    "details": {},
                }
            },
        )

    return user_id


# ---------------------------------------------------------------------------
# Convenience type alias — use in route signatures to declare auth requirement.
# Example:
#   async def my_route(user_id: CurrentUserId) -> ...:
# ---------------------------------------------------------------------------
CurrentUserId = Annotated[str, Depends(get_current_user_id)]
