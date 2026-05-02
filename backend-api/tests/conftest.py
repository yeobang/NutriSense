"""
Shared test fixtures for backend-api test suite.

Auth pattern:
  - auth_client  : TestClient with auth dependency overridden — use for all
                   authenticated route tests. No JWT/JWKS calls made.
  - plain_client : TestClient with no override — use for testing auth rejection
                   (403 from HTTPBearer when no token is sent).

Service-layer mocking:
  Use unittest.mock.patch at the route module level to isolate routes from
  their service dependencies (Supabase, Vision API, etc.).
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.auth import get_current_user_id
from app.main import app

# Stable test UUID — used as the authenticated user in auth_client fixtures.
MOCK_USER_ID = "00000000-0000-0000-0000-000000000001"


@pytest.fixture
def auth_client() -> TestClient:  # type: ignore[return]
    """
    TestClient with auth resolved to MOCK_USER_ID.

    Use for all route tests that require authentication. The dependency override
    avoids JWKS network calls entirely.
    """
    app.dependency_overrides[get_current_user_id] = lambda: MOCK_USER_ID
    with TestClient(app, raise_server_exceptions=True) as client:
        yield client
    app.dependency_overrides.clear()


@pytest.fixture
def plain_client() -> TestClient:  # type: ignore[return]
    """
    TestClient with no auth override.

    Auth dependency runs normally. Sending no Authorization header produces
    403 (HTTPBearer auto_error=True). Use for testing unauthenticated access.
    """
    app.dependency_overrides.clear()
    with TestClient(app, raise_server_exceptions=False) as client:
        yield client


@pytest.fixture(autouse=True)
def _pin_normalization_catalog_to_fixture(monkeypatch):
    """Force the OCR normalisation matcher to use the in-repo fixture.

    Without this, `match_catalog` would lazy-load the live Supabase catalog
    on first call. Tests assert against fixture-shaped IDs (`cat-*`) and
    canonical names, so we set the module cache explicitly each test so
    behaviour is deterministic and offline.
    """
    from app.services import normalization
    monkeypatch.setattr(
        normalization,
        "_CATALOG_LOOKUP",
        normalization._build_lookup_from_fixture(),
    )
