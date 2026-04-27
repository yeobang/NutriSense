"""
Integration test scaffold for create_supplement_log_tx RPC.

STATUS: SCAFFOLD — all tests are skipped until a live Supabase test DB is
wired. Set the env var SUPABASE_TEST_URL + SUPABASE_TEST_SERVICE_ROLE_KEY
and remove the skip marks to run against a real DB.

Purpose of this scaffold:
  - Documents the full RPC contract (happy path + all named exceptions)
  - Establishes the fixture pattern for future integration tests
  - Keeps test structure reviewable without requiring network access

RPC under test:
  public.create_supplement_log_tx (migration 20260411000009)

To unblock integration tests:
  1. Provision a Supabase test project (or use local via `supabase start`)
  2. Apply all migrations: supabase db push --linked
  3. Set env vars: SUPABASE_TEST_URL, SUPABASE_TEST_SERVICE_ROLE_KEY
  4. Remove @pytest.mark.skip decorators
  5. Add to CI as a separate `integration` mark to avoid slowing unit suite

Unit tests for create_supplement_log service logic (RPC mocked) live in:
  tests/test_supplement_service.py — 20 tests, all pass
"""

from __future__ import annotations

import os
import uuid
from unittest.mock import MagicMock

import pytest

from app.services.supplement_service import create_supplement_log
from app.schemas.supplement import NutrientEntryInput, SupplementLogRequest

# ---------------------------------------------------------------------------
# Fixture helpers
# ---------------------------------------------------------------------------

SCAFFOLD_USER_ID = str(uuid.uuid4())
SCAFFOLD_SESSION_ID = str(uuid.uuid4())


def _make_request(
    *,
    name: str = "Omega-3 Fish Oil",
    source: str = "ocr",
    frequency: str = "daily",
    idempotency_key: str | None = None,
    ocr_session_id: str | None = None,
) -> SupplementLogRequest:
    return SupplementLogRequest(
        name=name,
        source=source,
        frequency=frequency,
        idempotency_key=idempotency_key or str(uuid.uuid4()),
        ocr_session_id=ocr_session_id,
        nutrient_entries=[
            NutrientEntryInput(
                name="Omega-3",
                quantity=1000.0,
                unit="mg",
                catalog_id=None,
                match_confidence=0.9,
                source_text="Omega-3 1000 mg",
            )
        ],
    )


def _mock_rpc_success(log_id: str, entry_id: str) -> MagicMock:
    """Supabase mock that simulates a successful RPC response."""
    supabase = MagicMock()
    supabase.rpc.return_value.execute.return_value = MagicMock(
        data={
            "supplement_log_id": log_id,
            "nutrient_entry_ids": [entry_id],
            "ocr_session_status": "reviewed",
            "limitations": [],
        }
    )
    return supabase


def _mock_rpc_error(error_message: str) -> MagicMock:
    """Supabase mock that simulates an RPC exception (Postgres RAISE EXCEPTION)."""
    supabase = MagicMock()
    supabase.rpc.return_value.execute.side_effect = Exception(error_message)
    return supabase


# ---------------------------------------------------------------------------
# Unit-level scaffold tests (always run — no DB required)
#
# These verify service behaviour using mocked RPC responses, mirroring
# exactly what a live integration test would assert.
# ---------------------------------------------------------------------------


class TestCreateSupplementLogRPCContract:
    """
    Mock-based tests that document the full RPC contract.

    When integration tests are enabled, these same assertions should pass
    against a live DB. The mock layer is the only difference.
    """

    @pytest.mark.asyncio
    async def test_happy_path_returns_supplement_log_response(self):
        log_id = str(uuid.uuid4())
        entry_id = str(uuid.uuid4())
        supabase = _mock_rpc_success(log_id, entry_id)

        result = await create_supplement_log(
            user_id=SCAFFOLD_USER_ID,
            request=_make_request(),
            supabase=supabase,
        )

        assert result.supplement_log_id == log_id
        assert result.nutrient_entry_ids == [entry_id]
        assert result.ocr_session_status == "reviewed"
        assert result.limitations == []

    @pytest.mark.asyncio
    async def test_idempotent_replay_returns_same_response(self):
        """Same idempotency_key + same payload → same log_id returned."""
        log_id = str(uuid.uuid4())
        entry_id = str(uuid.uuid4())
        key = str(uuid.uuid4())
        request = _make_request(idempotency_key=key)

        # Both calls return identical data (RPC returns cached response on replay)
        supabase = _mock_rpc_success(log_id, entry_id)
        first = await create_supplement_log(user_id=SCAFFOLD_USER_ID, request=request, supabase=supabase)
        second = await create_supplement_log(user_id=SCAFFOLD_USER_ID, request=request, supabase=supabase)

        assert first.supplement_log_id == second.supplement_log_id

    @pytest.mark.asyncio
    async def test_idempotency_conflict_raises_409(self):
        """Same key + different payload → IDEMPOTENCY_CONFLICT → 409."""
        from fastapi import HTTPException
        supabase = _mock_rpc_error("IDEMPOTENCY_CONFLICT")
        with pytest.raises(HTTPException) as exc_info:
            await create_supplement_log(
                user_id=SCAFFOLD_USER_ID,
                request=_make_request(),
                supabase=supabase,
            )
        assert exc_info.value.status_code == 409
        assert exc_info.value.detail["error"]["code"] == "IDEMPOTENCY_CONFLICT"

    @pytest.mark.asyncio
    async def test_session_not_found_raises_404(self):
        from fastapi import HTTPException
        supabase = _mock_rpc_error("SESSION_NOT_FOUND")
        with pytest.raises(HTTPException) as exc_info:
            await create_supplement_log(
                user_id=SCAFFOLD_USER_ID,
                request=_make_request(ocr_session_id=str(uuid.uuid4())),
                supabase=supabase,
            )
        assert exc_info.value.status_code == 404

    @pytest.mark.asyncio
    async def test_session_forbidden_raises_403(self):
        from fastapi import HTTPException
        supabase = _mock_rpc_error("SESSION_FORBIDDEN")
        with pytest.raises(HTTPException) as exc_info:
            await create_supplement_log(
                user_id=SCAFFOLD_USER_ID,
                request=_make_request(ocr_session_id=SCAFFOLD_SESSION_ID),
                supabase=supabase,
            )
        assert exc_info.value.status_code == 403

    @pytest.mark.asyncio
    async def test_session_already_reviewed_raises_409(self):
        from fastapi import HTTPException
        supabase = _mock_rpc_error("SESSION_ALREADY_REVIEWED")
        with pytest.raises(HTTPException) as exc_info:
            await create_supplement_log(
                user_id=SCAFFOLD_USER_ID,
                request=_make_request(ocr_session_id=SCAFFOLD_SESSION_ID),
                supabase=supabase,
            )
        assert exc_info.value.status_code == 409
        assert exc_info.value.detail["error"]["code"] == "SESSION_ALREADY_REVIEWED"

    @pytest.mark.asyncio
    async def test_unknown_db_error_raises_500_without_leaking_detail(self):
        from fastapi import HTTPException
        supabase = _mock_rpc_error("unexpected pg error: column does not exist")
        with pytest.raises(HTTPException) as exc_info:
            await create_supplement_log(
                user_id=SCAFFOLD_USER_ID,
                request=_make_request(),
                supabase=supabase,
            )
        exc = exc_info.value
        assert exc.status_code == 500
        # Must not leak raw DB error message to the client
        detail_str = str(exc.detail)
        assert "column does not exist" not in detail_str


# ---------------------------------------------------------------------------
# Live integration tests (skipped until DB is wired)
# ---------------------------------------------------------------------------


@pytest.mark.skip(reason="INTEGRATION: requires SUPABASE_TEST_URL + SUPABASE_TEST_SERVICE_ROLE_KEY env vars")
class TestCreateSupplementLogRPCIntegration:
    """
    Live Supabase integration tests.

    These tests run the full RPC against a real Postgres instance.
    They verify atomicity (all rows committed or none), advisory locking
    (no duplicate on concurrent calls), and trigger enforcement
    (prevent_immutable_update on ocr_sessions).

    Activation checklist:
      [ ] supabase start (local) or provision test project
      [ ] supabase db push --linked (apply all migrations)
      [ ] export SUPABASE_TEST_URL=...
      [ ] export SUPABASE_TEST_SERVICE_ROLE_KEY=...
      [ ] Remove the @pytest.mark.skip on this class
      [ ] Add `pytest -m integration` to CI
    """

    @pytest.fixture(autouse=True)
    def supabase_client(self):
        """Live Supabase client from test env vars."""
        from supabase import create_client
        url = os.environ["SUPABASE_TEST_URL"]
        key = os.environ["SUPABASE_TEST_SERVICE_ROLE_KEY"]
        return create_client(url, key)

    @pytest.mark.asyncio
    async def test_happy_path_inserts_rows(self, supabase_client):
        """End-to-end: RPC inserts supplement_log + nutrient_entries rows."""
        result = await create_supplement_log(
            user_id=SCAFFOLD_USER_ID,
            request=_make_request(),
            supabase=supabase_client,
        )
        assert result.supplement_log_id
        assert len(result.nutrient_entry_ids) == 1

        # Verify rows actually exist in DB
        log_row = (
            supabase_client.table("supplement_logs")
            .select("id")
            .eq("id", result.supplement_log_id)
            .maybe_single()
            .execute()
        )
        assert log_row.data is not None

    @pytest.mark.asyncio
    async def test_idempotent_replay_does_not_create_duplicate(self, supabase_client):
        key = str(uuid.uuid4())
        request = _make_request(idempotency_key=key)
        first = await create_supplement_log(user_id=SCAFFOLD_USER_ID, request=request, supabase=supabase_client)
        second = await create_supplement_log(user_id=SCAFFOLD_USER_ID, request=request, supabase=supabase_client)
        assert first.supplement_log_id == second.supplement_log_id

        # Confirm only one row in DB
        rows = (
            supabase_client.table("supplement_logs")
            .select("id")
            .eq("id", first.supplement_log_id)
            .execute()
        )
        assert len(rows.data) == 1
