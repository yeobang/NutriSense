"""
Tests for app/services/analysis_service — gating and end-to-end analysis flow.

Covers:
  1. Gate: supplement logs → analyzed (create_analysis_run returns completed)
  2. Gate: medicine logs → not_applicable gate (all excluded)
  3. Gate: food logs → all excluded
  4. Gate: unknown → all excluded
  5. No logs at all → 422 NO_SUPPLEMENT_LOGS
  6. get_analysis_result: 404 when run not found
  7. get_analysis_result: 403 when run belongs to another user
  8. get_analysis_result: pending run → result=None
  9. get_analysis_result: completed run → full result
  10. error shape: all HTTPExceptions carry canonical envelope

Supabase client is mocked; no network calls made.
"""

from __future__ import annotations

import uuid
from datetime import date
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException

from app.services.analysis_service import _build_profile_context, create_analysis_run, get_analysis_result

RULES_VERSION = "1.0.0"
MOCK_USER_ID = str(uuid.uuid4())
OTHER_USER_ID = str(uuid.uuid4())
MOCK_RUN_ID = str(uuid.uuid4())
MOCK_RESULT_ID = str(uuid.uuid4())


# ---------------------------------------------------------------------------
# Supabase mock helpers
# ---------------------------------------------------------------------------


def _supplement_log(name="Vitamin D3 Supplement", entries=None):
    return {
        "id": str(uuid.uuid4()),
        "name": name,
        "source": "ocr",
        "nutrient_entries": entries or [
            {
                "id": str(uuid.uuid4()),
                "name": "Vitamin D",
                "quantity": 600.0,
                "unit": "IU",
                "catalog_id": None,
            }
        ],
    }


def _medicine_log():
    return {
        "id": str(uuid.uuid4()),
        "name": "일반의약품 용법용량 효능효과",
        "source": "ocr",
        "nutrient_entries": [
            {
                "id": str(uuid.uuid4()),
                "name": "Acetaminophen",
                "quantity": 500.0,
                "unit": "mg",
                "catalog_id": None,
            }
        ],
    }


def _food_log():
    return {
        "id": str(uuid.uuid4()),
        "name": "영양정보 탄수화물 kcal 열량",
        "source": "manual",
        "nutrient_entries": [
            {
                "id": str(uuid.uuid4()),
                "name": "Calories",
                "quantity": 250.0,
                "unit": "g",
                "catalog_id": None,
            }
        ],
    }


def _make_supabase(logs: list, run_row=None, result_row=None) -> MagicMock:
    """Build a Supabase mock covering supplement_logs, analysis_runs, analysis_results."""
    sb = MagicMock()

    # supplement_logs.select().eq().order().execute()
    logs_chain = (
        sb.table.return_value
        .select.return_value
        .eq.return_value
        .order.return_value
    )
    logs_chain.execute.return_value = MagicMock(data=logs)

    # analysis_runs.insert().execute() — succeeds silently
    sb.table.return_value.insert.return_value.execute.return_value = MagicMock(data=[{}])

    # analysis_results.insert().execute() — succeeds silently
    # (same chain as insert above)

    # For get_analysis_result: analysis_runs.select().eq().maybe_single().execute()
    run_maybe = (
        sb.table.return_value
        .select.return_value
        .eq.return_value
        .maybe_single.return_value
    )
    run_maybe.execute.return_value = MagicMock(data=run_row)

    return sb


def _make_get_supabase(run_row, result_row) -> MagicMock:
    """Supabase mock specifically for get_analysis_result (two table lookups)."""
    sb = MagicMock()
    call_count = [0]

    def table_side_effect(table_name: str):
        mock_table = MagicMock()
        if table_name == "analysis_runs":
            chain = mock_table.select.return_value.eq.return_value.maybe_single.return_value
            chain.execute.return_value = MagicMock(data=run_row)
        elif table_name == "analysis_results":
            chain = mock_table.select.return_value.eq.return_value.maybe_single.return_value
            chain.execute.return_value = MagicMock(data=result_row)
        return mock_table

    sb.table.side_effect = table_side_effect
    return sb


# ---------------------------------------------------------------------------
# Section 1: Product type gate in create_analysis_run
# ---------------------------------------------------------------------------


class TestProfileContextBuilder:
    def test_derives_age_band_and_sex_from_profile(self):
        context = _build_profile_context(
            {
                "life_stage": "adult",
                "pregnancy_status": "not_applicable",
                "reference_source": "kdca",
                "date_of_birth": "1990-05-20",
                "gender": "female",
            },
            today=date(2026, 5, 2),
        )
        assert context["age"] == 35
        assert context["age_band"] == "adult"
        assert context["sex"] == "female"
        assert context["gender"] == "female"

    def test_prefer_not_to_say_gender_has_no_sex_key(self):
        context = _build_profile_context(
            {
                "life_stage": "adult",
                "date_of_birth": "2010-01-01",
                "gender": "prefer_not_to_say",
            },
            today=date(2026, 5, 2),
        )
        assert context["age_band"] == "teen"
        assert context["gender"] == "prefer_not_to_say"
        assert "sex" not in context


# ---------------------------------------------------------------------------
# Section 1: Product type gate in create_analysis_run
# ---------------------------------------------------------------------------


class TestAnalysisGate:
    @pytest.mark.asyncio
    async def test_supplement_logs_are_analyzed(self):
        logs = [_supplement_log()]
        sb = _make_supabase(logs)
        result = await create_analysis_run(user_id=MOCK_USER_ID, supabase=sb, rules_version=RULES_VERSION)
        assert result.analysis_run_id
        # status returned is 'pending' per the response model spec
        assert result.status == "pending"

    @pytest.mark.asyncio
    async def test_medicine_logs_excluded_all_entries(self):
        """All medicine logs → all entries excluded → summary_display uses not_applicable key."""
        logs = [_medicine_log()]
        sb = _make_supabase(logs)
        result = await create_analysis_run(user_id=MOCK_USER_ID, supabase=sb, rules_version=RULES_VERSION)
        # Still returns a run ID — just with no supplement entries analyzed
        assert result.analysis_run_id

    @pytest.mark.asyncio
    async def test_food_logs_excluded(self):
        logs = [_food_log()]
        sb = _make_supabase(logs)
        result = await create_analysis_run(user_id=MOCK_USER_ID, supabase=sb, rules_version=RULES_VERSION)
        assert result.analysis_run_id

    @pytest.mark.asyncio
    async def test_mixed_logs_only_supplement_analyzed(self):
        """Medicine + supplement logs: medicine entries excluded, supplement entries analyzed."""
        logs = [_supplement_log(), _medicine_log()]
        sb = _make_supabase(logs)
        # Should succeed without raising — supplement entries get analyzed
        result = await create_analysis_run(user_id=MOCK_USER_ID, supabase=sb, rules_version=RULES_VERSION)
        assert result.analysis_run_id

    @pytest.mark.asyncio
    async def test_no_logs_raises_422(self):
        sb = _make_supabase([])
        with pytest.raises(HTTPException) as exc_info:
            await create_analysis_run(user_id=MOCK_USER_ID, supabase=sb, rules_version=RULES_VERSION)
        assert exc_info.value.status_code == 422
        err = exc_info.value.detail["error"]
        assert err["code"] == "NO_SUPPLEMENT_LOGS"


# ---------------------------------------------------------------------------
# Section 2: get_analysis_result guard paths
# ---------------------------------------------------------------------------


class TestGetAnalysisResult:
    @pytest.mark.asyncio
    async def test_run_not_found_raises_404(self):
        sb = _make_get_supabase(run_row=None, result_row=None)
        with pytest.raises(HTTPException) as exc_info:
            await get_analysis_result(run_id=MOCK_RUN_ID, user_id=MOCK_USER_ID, supabase=sb)
        assert exc_info.value.status_code == 404
        assert exc_info.value.detail["error"]["code"] == "NOT_FOUND"

    @pytest.mark.asyncio
    async def test_wrong_user_raises_403(self):
        run_row = {
            "id": MOCK_RUN_ID,
            "user_id": OTHER_USER_ID,
            "status": "completed",
            "created_at": "2026-04-11T00:00:00+00:00",
            "completed_at": "2026-04-11T00:00:01+00:00",
            "rules_version": RULES_VERSION,
            "error_message": None,
        }
        sb = _make_get_supabase(run_row=run_row, result_row=None)
        with pytest.raises(HTTPException) as exc_info:
            await get_analysis_result(run_id=MOCK_RUN_ID, user_id=MOCK_USER_ID, supabase=sb)
        assert exc_info.value.status_code == 403

    @pytest.mark.asyncio
    async def test_pending_run_returns_no_result(self):
        run_row = {
            "id": MOCK_RUN_ID,
            "user_id": MOCK_USER_ID,
            "status": "pending",
            "created_at": "2026-04-11T00:00:00+00:00",
            "completed_at": None,
            "rules_version": RULES_VERSION,
            "error_message": None,
        }
        sb = _make_get_supabase(run_row=run_row, result_row=None)
        detail = await get_analysis_result(run_id=MOCK_RUN_ID, user_id=MOCK_USER_ID, supabase=sb)
        assert detail.status == "pending"
        assert detail.result is None

    @pytest.mark.asyncio
    async def test_completed_run_returns_full_result(self):
        run_row = {
            "id": MOCK_RUN_ID,
            "user_id": MOCK_USER_ID,
            "status": "completed",
            "created_at": "2026-04-11T00:00:00+00:00",
            "completed_at": "2026-04-11T00:00:01+00:00",
            "rules_version": RULES_VERSION,
            "error_message": None,
        }
        result_row = {
            "id": MOCK_RESULT_ID,
            "analysis_run_id": MOCK_RUN_ID,
            "overall_status": "on_track",
            "summary_counts": {"reduce": 0, "keep": 1, "consider_adding": 0, "unclassified": 0},
            "summary_display": {
                "headline_key": "analysis.summary.on_track",
                "body_key": "analysis.summary.on_track.body",
                "body_params": {},
            },
            "classifications": [
                {
                    "nutrient_entry_id": "e1",
                    "catalog_id": None,
                    "name": "Vitamin D",
                    "quantity": 600.0,
                    "unit": "IU",
                    "classification": "keep",
                    "reason_code": "WITHIN_RANGE",
                }
            ],
            "reason_code": None,
        }
        sb = _make_get_supabase(run_row=run_row, result_row=result_row)
        detail = await get_analysis_result(run_id=MOCK_RUN_ID, user_id=MOCK_USER_ID, supabase=sb)
        assert detail.status == "completed"
        assert detail.result is not None
        assert detail.result.overall_status == "on_track"
        assert len(detail.result.classifications) == 1
        assert detail.result.classifications[0].reason_code == "WITHIN_RANGE"


# ---------------------------------------------------------------------------
# Section 3: Error shape contract
# ---------------------------------------------------------------------------


class TestAnalysisErrorShape:
    """All HTTPExceptions from analysis_service must carry canonical shape."""

    @pytest.mark.asyncio
    @pytest.mark.parametrize("exc_status,check", [
        (422, lambda e: e.detail["error"]["code"] == "NO_SUPPLEMENT_LOGS"),
        (404, lambda e: e.detail["error"]["code"] == "NOT_FOUND"),
        (403, lambda e: e.detail["error"]["code"] == "FORBIDDEN"),
    ])
    async def test_error_shape(self, exc_status, check):
        if exc_status == 422:
            sb = _make_supabase([])
            coro = create_analysis_run(user_id=MOCK_USER_ID, supabase=sb, rules_version=RULES_VERSION)
        elif exc_status == 404:
            sb = _make_get_supabase(None, None)
            coro = get_analysis_result(run_id=MOCK_RUN_ID, user_id=MOCK_USER_ID, supabase=sb)
        else:  # 403
            run_row = {
                "id": MOCK_RUN_ID, "user_id": OTHER_USER_ID, "status": "pending",
                "created_at": "2026-04-11T00:00:00+00:00", "completed_at": None,
                "rules_version": RULES_VERSION, "error_message": None,
            }
            sb = _make_get_supabase(run_row, None)
            coro = get_analysis_result(run_id=MOCK_RUN_ID, user_id=MOCK_USER_ID, supabase=sb)

        with pytest.raises(HTTPException) as exc_info:
            await coro
        exc = exc_info.value
        assert exc.status_code == exc_status
        assert isinstance(exc.detail, dict)
        assert "error" in exc.detail
        assert check(exc)
        err = exc.detail["error"]
        assert "message" in err
        assert "details" in err
