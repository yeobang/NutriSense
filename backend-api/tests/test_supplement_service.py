"""
Tests for app/services/supplement_service.py

Covers:
  1. compute_request_hash — determinism, idempotency_key exclusion,
     entry order-independence
  2. Happy path — first call returns SupplementLogResponse
  3. Idempotent replay — same key + same hash returns cached response (no 409)
  4. Idempotency conflict — same key + different hash raises 409
  5. Session not found — RPC raises SESSION_NOT_FOUND, service raises 404
  6. Session already reviewed — RPC raises SESSION_ALREADY_REVIEWED, raises 409
  7. Session forbidden — RPC raises SESSION_FORBIDDEN, service raises 403
  8. Race / unique violation — unknown DB error raises 500

The Supabase client is mocked via unittest.mock so no network calls are made.
The RPC's internal Postgres logic is exercised by integration tests (not here).
"""

from __future__ import annotations

import hashlib
import json
from typing import Any
from unittest.mock import MagicMock, patch

import pytest
from fastapi import HTTPException

from app.schemas.supplement import NutrientEntryInput, SupplementLogRequest
from app.services.supplement_service import (
    _map_rpc_error,
    compute_request_hash,
    create_supplement_log,
)


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------


def _make_request(
    *,
    idempotency_key: str | None = "key-001",
    ocr_session_id: str | None = None,
    name: str = "Brand X Multivitamin",
    source: str = "ocr",
    frequency: str | None = "daily",
    brand: str | None = None,
    sku: str | None = None,
    batch_number: str | None = None,
    time_of_day: str | None = None,
    with_food: bool | None = None,
    every_other_day: bool = False,
    notes: str | None = None,
    entries: list[dict] | None = None,
) -> SupplementLogRequest:
    """Build a SupplementLogRequest with sensible defaults."""
    if entries is None:
        entries = [
            {
                "name": "Vitamin C",
                "quantity": 500.0,
                "unit": "mg",
                "catalog_id": "00000000-0002-0000-0000-000000000000",
                "match_confidence": 0.98,
                "source_text": "Vitamin C 500 mg",
            },
            {
                "name": "Vitamin D3",
                "quantity": 1000.0,
                "unit": "IU",
                "catalog_id": "00000000-0003-0000-0000-000000000000",
                "match_confidence": 0.95,
                "source_text": "Vitamin D3 1000 IU",
            },
        ]
    return SupplementLogRequest(
        idempotency_key=idempotency_key,
        ocr_session_id=ocr_session_id,
        name=name,
        source=source,
        frequency=frequency,
        brand=brand,
        sku=sku,
        batch_number=batch_number,
        time_of_day=time_of_day,
        with_food=with_food,
        every_other_day=every_other_day,
        notes=notes,
        nutrient_entries=[NutrientEntryInput(**e) for e in entries],
    )


def _make_supabase_mock(rpc_return: Any = None, rpc_raises: Exception | None = None) -> MagicMock:
    """
    Return a Supabase client mock whose .rpc(...).execute() either
    returns a mock with .data = rpc_return or raises rpc_raises.
    """
    execute_mock = MagicMock()
    if rpc_raises is not None:
        execute_mock.execute.side_effect = rpc_raises
    else:
        response = MagicMock()
        response.data = rpc_return
        execute_mock.execute.return_value = response

    supabase = MagicMock()
    supabase.rpc.return_value = execute_mock
    return supabase


_GOOD_RPC_DATA = {
    "supplement_log_id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
    "nutrient_entry_ids": [
        "a1b2c3d4-0001-0000-0000-000000000001",
        "a1b2c3d4-0002-0000-0000-000000000002",
    ],
    "ocr_session_status": None,
    "limitations": [],
}


# ---------------------------------------------------------------------------
# compute_request_hash
# ---------------------------------------------------------------------------


class TestComputeRequestHash:
    def test_deterministic_same_input(self):
        req = _make_request()
        assert compute_request_hash(req) == compute_request_hash(req)

    def test_excludes_idempotency_key(self):
        """Two requests differing only in idempotency_key must have the same hash."""
        req_a = _make_request(idempotency_key="key-aaa")
        req_b = _make_request(idempotency_key="key-bbb")
        assert compute_request_hash(req_a) == compute_request_hash(req_b)

    def test_no_idempotency_key_same_hash(self):
        """Hash is the same whether idempotency_key is None or set."""
        req_with = _make_request(idempotency_key="some-key")
        req_without = _make_request(idempotency_key=None)
        assert compute_request_hash(req_with) == compute_request_hash(req_without)

    def test_entry_order_independent(self):
        """Swapping nutrient_entries order must not change the hash."""
        entries_ab = [
            {"name": "Vitamin C", "quantity": 500.0, "unit": "mg",
             "catalog_id": None, "match_confidence": None, "source_text": None},
            {"name": "Vitamin D3", "quantity": 1000.0, "unit": "IU",
             "catalog_id": None, "match_confidence": None, "source_text": None},
        ]
        entries_ba = list(reversed(entries_ab))
        req_ab = _make_request(entries=entries_ab)
        req_ba = _make_request(entries=entries_ba)
        assert compute_request_hash(req_ab) == compute_request_hash(req_ba)

    def test_different_payload_different_hash(self):
        req_a = _make_request(name="Brand X")
        req_b = _make_request(name="Brand Y")
        assert compute_request_hash(req_a) != compute_request_hash(req_b)

    def test_metadata_changes_hash(self):
        req_a = _make_request(brand="Brand A", time_of_day="08:00", with_food=True)
        req_b = _make_request(brand="Brand B", time_of_day="08:00", with_food=True)
        assert compute_request_hash(req_a) != compute_request_hash(req_b)

    def test_returns_sha256_hex(self):
        """Hash is a 64-character lowercase hex string (SHA-256)."""
        h = compute_request_hash(_make_request())
        assert len(h) == 64
        assert h == h.lower()
        int(h, 16)  # must parse as hex


# ---------------------------------------------------------------------------
# _map_rpc_error
# ---------------------------------------------------------------------------


class TestMapRpcError:
    def test_idempotency_conflict(self):
        exc = _map_rpc_error("...IDEMPOTENCY_CONFLICT...")
        assert exc.status_code == 409
        assert exc.detail["error"]["code"] == "IDEMPOTENCY_CONFLICT"

    def test_session_not_found(self):
        exc = _map_rpc_error("SESSION_NOT_FOUND")
        assert exc.status_code == 404

    def test_session_forbidden(self):
        exc = _map_rpc_error("SESSION_FORBIDDEN")
        assert exc.status_code == 403

    def test_session_already_reviewed(self):
        exc = _map_rpc_error("SESSION_ALREADY_REVIEWED")
        assert exc.status_code == 409
        assert exc.detail["error"]["code"] == "SESSION_ALREADY_REVIEWED"

    def test_unknown_returns_none(self):
        assert _map_rpc_error("some random db error") is None


# ---------------------------------------------------------------------------
# create_supplement_log — happy path
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
class TestCreateSupplementLogHappyPath:
    async def test_first_request_returns_response(self):
        """First call: RPC returns data, service parses it correctly."""
        supabase = _make_supabase_mock(rpc_return=_GOOD_RPC_DATA)
        req = _make_request()

        result = await create_supplement_log(
            user_id="user-uuid-001",
            request=req,
            supabase=supabase,
        )

        assert result.supplement_log_id == _GOOD_RPC_DATA["supplement_log_id"]
        assert result.nutrient_entry_ids == _GOOD_RPC_DATA["nutrient_entry_ids"]
        assert result.ocr_session_status is None
        assert result.limitations == []

    async def test_rpc_called_with_correct_params(self):
        """RPC is called with user_id, idempotency_key, request_hash, and entries."""
        supabase = _make_supabase_mock(rpc_return=_GOOD_RPC_DATA)
        req = _make_request(idempotency_key="key-abc", name="Test Supplement")

        await create_supplement_log(
            user_id="user-uuid-001",
            request=req,
            supabase=supabase,
        )

        call_kwargs = supabase.rpc.call_args
        fn_name, params = call_kwargs[0]
        assert fn_name == "create_supplement_log_tx"
        assert params["p_user_id"] == "user-uuid-001"
        assert params["p_idempotency_key"] == "key-abc"
        assert params["p_name"] == "Test Supplement"
        # Hash must be 64-char hex
        assert len(params["p_request_hash"]) == 64
        assert isinstance(params["p_nutrient_entries"], list)

    async def test_rpc_called_with_metadata_params(self):
        """B020 metadata is passed through to the RPC."""
        supabase = _make_supabase_mock(rpc_return=_GOOD_RPC_DATA)
        req = _make_request(
            brand="Brand X",
            sku="SKU-001",
            batch_number="LOT-42",
            time_of_day="08:30",
            with_food=True,
            every_other_day=True,
        )

        await create_supplement_log(
            user_id="user-uuid-001",
            request=req,
            supabase=supabase,
        )

        _, params = supabase.rpc.call_args[0]
        assert params["p_brand"] == "Brand X"
        assert params["p_sku"] == "SKU-001"
        assert params["p_batch_number"] == "LOT-42"
        assert params["p_time_of_day"] == "08:30"
        assert params["p_with_food"] is True
        assert params["p_every_other_day"] is True

    async def test_ocr_session_status_populated(self):
        """When ocr_session_id is provided, ocr_session_status reflects RPC response."""
        data = {**_GOOD_RPC_DATA, "ocr_session_status": "reviewed"}
        supabase = _make_supabase_mock(rpc_return=data)
        req = _make_request(ocr_session_id="sess-uuid-001")

        result = await create_supplement_log(
            user_id="user-uuid-001",
            request=req,
            supabase=supabase,
        )

        assert result.ocr_session_status == "reviewed"


# ---------------------------------------------------------------------------
# Idempotent replay
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
class TestIdempotentReplay:
    async def test_replay_returns_same_response(self):
        """
        On an idempotent replay the RPC returns the cached response_snapshot.
        From the service's perspective this is indistinguishable from a first call —
        both return a valid SupplementLogResponse with the original IDs.
        """
        cached_data = {
            "supplement_log_id": "original-log-id",
            "nutrient_entry_ids": ["original-entry-id"],
            "ocr_session_status": None,
            "limitations": [],
        }
        supabase = _make_supabase_mock(rpc_return=cached_data)
        req = _make_request(idempotency_key="key-replay")

        result = await create_supplement_log(
            user_id="user-uuid-001",
            request=req,
            supabase=supabase,
        )

        assert result.supplement_log_id == "original-log-id"
        assert result.nutrient_entry_ids == ["original-entry-id"]


# ---------------------------------------------------------------------------
# Idempotency conflict
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
class TestIdempotencyConflict:
    async def test_conflict_raises_409(self):
        """
        Same idempotency_key with a different payload → RPC raises IDEMPOTENCY_CONFLICT
        → service raises HTTP 409 with code IDEMPOTENCY_CONFLICT.
        """
        supabase = _make_supabase_mock(
            rpc_raises=Exception("IDEMPOTENCY_CONFLICT: key reused with different payload")
        )
        req = _make_request(idempotency_key="key-conflict", name="Different Name")

        with pytest.raises(HTTPException) as exc_info:
            await create_supplement_log(
                user_id="user-uuid-001",
                request=req,
                supabase=supabase,
            )

        assert exc_info.value.status_code == 409
        assert exc_info.value.detail["error"]["code"] == "IDEMPOTENCY_CONFLICT"


# ---------------------------------------------------------------------------
# Session validation errors
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
class TestSessionValidation:
    async def test_session_not_found_raises_404(self):
        supabase = _make_supabase_mock(
            rpc_raises=Exception("SESSION_NOT_FOUND: ocr_session_id does not exist")
        )
        req = _make_request(ocr_session_id="no-such-session")

        with pytest.raises(HTTPException) as exc_info:
            await create_supplement_log(
                user_id="user-uuid-001",
                request=req,
                supabase=supabase,
            )

        assert exc_info.value.status_code == 404

    async def test_session_forbidden_raises_403(self):
        supabase = _make_supabase_mock(
            rpc_raises=Exception("SESSION_FORBIDDEN: belongs to another user")
        )
        req = _make_request(ocr_session_id="other-users-session")

        with pytest.raises(HTTPException) as exc_info:
            await create_supplement_log(
                user_id="user-uuid-001",
                request=req,
                supabase=supabase,
            )

        assert exc_info.value.status_code == 403

    async def test_session_already_reviewed_raises_409(self):
        supabase = _make_supabase_mock(
            rpc_raises=Exception("SESSION_ALREADY_REVIEWED: already confirmed")
        )
        req = _make_request(ocr_session_id="reviewed-session")

        with pytest.raises(HTTPException) as exc_info:
            await create_supplement_log(
                user_id="user-uuid-001",
                request=req,
                supabase=supabase,
            )

        assert exc_info.value.status_code == 409
        assert exc_info.value.detail["error"]["code"] == "SESSION_ALREADY_REVIEWED"


# ---------------------------------------------------------------------------
# Race / unknown DB error
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
class TestUnknownDbError:
    async def test_unknown_db_error_raises_500(self):
        """
        An unrecognised DB error (e.g. unexpected constraint, network fault)
        must raise 500 INTERNAL_ERROR rather than leaking the raw message.
        """
        supabase = _make_supabase_mock(
            rpc_raises=Exception("connection timeout")
        )
        req = _make_request()

        with pytest.raises(HTTPException) as exc_info:
            await create_supplement_log(
                user_id="user-uuid-001",
                request=req,
                supabase=supabase,
            )

        assert exc_info.value.status_code == 500
        assert exc_info.value.detail["error"]["code"] == "INTERNAL_ERROR"
        # Raw DB message must not be exposed
        assert "connection timeout" not in str(exc_info.value.detail)
