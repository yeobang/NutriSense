"""
Live persistence-boundary integration tests for Supabase-backed backend flows.

These tests require a real Supabase project with the repo migrations applied.
They intentionally keep external providers mocked while exercising real DB
reads, writes, triggers, and the supplement RPC.
"""

from __future__ import annotations

import uuid
from unittest.mock import AsyncMock, patch

import pytest

from app.schemas.supplement import NutrientEntryInput, SupplementLogRequest
from app.services.analysis_service import create_analysis_run
from app.services.ocr_service import normalize_ocr_session
from app.services.supplement_service import create_supplement_log
from tests.integration_helpers import create_integration_client, make_test_email

pytestmark = [pytest.mark.integration]


def _fetch_single(supabase, table_name: str, *, column: str, value: str, select: str = "*") -> dict:
    result = (
        supabase.table(table_name)
        .select(select)
        .eq(column, value)
        .maybe_single()
        .execute()
    )
    assert result.data is not None, f"expected row in {table_name} where {column}={value}"
    return result.data


def _insert_profile(supabase, user_id: str) -> None:
    supabase.table("profiles").insert({"id": user_id, "full_name": "Integration Test"}).execute()


def _insert_ocr_session(
    supabase,
    *,
    user_id: str,
    status: str = "pending",
    raw_text: str | None = None,
    normalized_result: dict | None = None,
    overall_confidence: float | None = None,
    product_type: str | None = None,
    product_type_confidence: float | None = None,
    classification_source: str | None = None,
) -> str:
    payload = {
        "user_id": user_id,
        "image_storage_path": f"test/{uuid.uuid4()}.jpg",
        "status": status,
    }
    if raw_text is not None:
        payload["raw_text"] = raw_text
    if normalized_result is not None:
        payload["normalized_result"] = normalized_result
    if overall_confidence is not None:
        payload["overall_confidence"] = overall_confidence
    if product_type is not None:
        payload["product_type"] = product_type
    if product_type_confidence is not None:
        payload["product_type_confidence"] = product_type_confidence
    if classification_source is not None:
        payload["classification_source"] = classification_source

    inserted = supabase.table("ocr_sessions").insert(payload).execute()
    return inserted.data[0]["id"]


def _make_supplement_request(*, ocr_session_id: str | None, idempotency_key: str | None = None) -> SupplementLogRequest:
    return SupplementLogRequest(
        idempotency_key=idempotency_key or str(uuid.uuid4()),
        ocr_session_id=ocr_session_id,
        name="Integration Vitamin D",
        frequency="daily",
        source="ocr" if ocr_session_id else "manual",
        notes="integration test",
        nutrient_entries=[
            NutrientEntryInput(
                name="Vitamin D3",
                quantity=600.0,
                unit="IU",
                catalog_id=None,
                match_confidence=0.98,
                source_text="Vitamin D3 600 IU",
            )
        ],
    )


@pytest.fixture
def live_supabase():
    return create_integration_client()


@pytest.fixture
def live_user(live_supabase):
    email = make_test_email()
    created = live_supabase.auth.admin.create_user(
        {
            "email": email,
            "password": "integration-pass-123",
            "email_confirm": True,
        }
    )
    user_id = created.user.id
    _insert_profile(live_supabase, user_id)
    try:
        yield user_id
    finally:
        live_supabase.auth.admin.delete_user(user_id)


class TestSupplementRpcPersistence:
    @pytest.mark.asyncio
    async def test_rpc_creates_supplement_log_and_nutrient_entries_atomically(
        self,
        live_supabase,
        live_user,
    ):
        session_id = _insert_ocr_session(live_supabase, user_id=live_user)

        response = await create_supplement_log(
            user_id=live_user,
            request=_make_supplement_request(ocr_session_id=session_id),
            supabase=live_supabase,
        )

        log_row = _fetch_single(
            live_supabase,
            "supplement_logs",
            column="id",
            value=response.supplement_log_id,
            select="id, user_id, name, source, ocr_session_id",
        )
        entry_rows = (
            live_supabase.table("nutrient_entries")
            .select("id, supplement_log_id, name, quantity, unit, source_text, match_confidence")
            .eq("supplement_log_id", response.supplement_log_id)
            .execute()
        ).data
        session_row = _fetch_single(
            live_supabase,
            "ocr_sessions",
            column="id",
            value=session_id,
            select="id, status, reviewed_at",
        )

        assert log_row["user_id"] == live_user
        assert log_row["ocr_session_id"] == session_id
        assert len(entry_rows) == 1
        assert entry_rows[0]["id"] in response.nutrient_entry_ids
        assert entry_rows[0]["name"] == "Vitamin D3"
        assert entry_rows[0]["unit"] == "IU"
        assert session_row["status"] == "reviewed"
        assert response.ocr_session_status == "reviewed"

    @pytest.mark.asyncio
    async def test_idempotency_replay_returns_same_row_without_duplicate_writes(
        self,
        live_supabase,
        live_user,
    ):
        session_id = _insert_ocr_session(live_supabase, user_id=live_user)
        key = str(uuid.uuid4())
        request = _make_supplement_request(ocr_session_id=session_id, idempotency_key=key)

        first = await create_supplement_log(user_id=live_user, request=request, supabase=live_supabase)
        second = await create_supplement_log(user_id=live_user, request=request, supabase=live_supabase)

        log_rows = (
            live_supabase.table("supplement_logs")
            .select("id")
            .eq("user_id", live_user)
            .eq("name", "Integration Vitamin D")
            .execute()
        ).data
        entry_rows = (
            live_supabase.table("nutrient_entries")
            .select("id")
            .eq("supplement_log_id", first.supplement_log_id)
            .execute()
        ).data

        assert first.supplement_log_id == second.supplement_log_id
        assert first.nutrient_entry_ids == second.nutrient_entry_ids
        assert len(log_rows) == 1
        assert len(entry_rows) == 1


class TestOCRAuditPersistence:
    @pytest.mark.asyncio
    async def test_normalize_ocr_session_persists_audit_and_classification_fields(
        self,
        live_supabase,
        live_user,
    ):
        session_id = _insert_ocr_session(live_supabase, user_id=live_user)
        raw_text = "Supplement Facts\nVitamin D3 600 IU"

        with patch(
            "app.services.ocr_service.run_document_text_detection",
            new=AsyncMock(return_value=(raw_text, 0.91)),
        ):
            response = await normalize_ocr_session(
                session_id=session_id,
                image_url="https://example.test/label.jpg",
                user_id=live_user,
                supabase=live_supabase,
            )

        persisted = _fetch_single(
            live_supabase,
            "ocr_sessions",
            column="id",
            value=session_id,
            select=(
                "id, raw_text, normalized_result, overall_confidence, "
                "product_type, product_type_confidence, classification_source"
            ),
        )

        assert persisted["raw_text"] == raw_text
        assert persisted["normalized_result"]["ingredients"][0]["name"] == "Vitamin D3"
        assert float(persisted["overall_confidence"]) == pytest.approx(0.91, rel=1e-3)
        assert persisted["product_type"] == "supplement"
        assert float(persisted["product_type_confidence"]) == pytest.approx(0.9, rel=1e-3)
        assert persisted["classification_source"] == "keyword_rules_v1"
        assert response.product_type.value == "supplement"


class TestAnalysisPersistence:
    @pytest.mark.asyncio
    async def test_analysis_run_and_result_persist_snapshot_rules_and_result_fields(
        self,
        live_supabase,
        live_user,
    ):
        session_id = _insert_ocr_session(
            live_supabase,
            user_id=live_user,
            raw_text="Supplement Facts\nVitamin D3 600 IU",
            normalized_result={
                "overall_confidence": 0.91,
                "confidence_level": "high",
                "needs_review": False,
                "ingredients": [
                    {
                        "original_text": "Vitamin D3 600 IU",
                        "name": "Vitamin D3",
                        "quantity": 600.0,
                        "unit": "IU",
                        "catalog_id": None,
                        "match_confidence": 0.98,
                        "needs_review": False,
                    }
                ],
            },
            overall_confidence=0.91,
            product_type="supplement",
            product_type_confidence=0.9,
            classification_source="keyword_rules_v1",
        )
        await create_supplement_log(
            user_id=live_user,
            request=_make_supplement_request(ocr_session_id=session_id),
            supabase=live_supabase,
        )

        response = await create_analysis_run(
            user_id=live_user,
            supabase=live_supabase,
            rules_version="1.0.0",
        )

        run_row = _fetch_single(
            live_supabase,
            "analysis_runs",
            column="id",
            value=response.analysis_run_id,
            select="id, user_id, status, input_snapshot, rules_version, completed_at",
        )
        result_row = _fetch_single(
            live_supabase,
            "analysis_results",
            column="analysis_run_id",
            value=response.analysis_run_id,
            select="id, analysis_run_id, overall_status, summary_counts, summary_display, classifications",
        )

        assert run_row["user_id"] == live_user
        assert run_row["status"] == "completed"
        assert run_row["rules_version"] == "1.0.0"
        assert run_row["input_snapshot"]["supplement_entry_count"] == 1
        assert run_row["input_snapshot"]["excluded_entry_count"] == 0
        assert run_row["input_snapshot"]["supplement_allowed_logs"] == 1
        assert run_row["completed_at"] is not None

        assert result_row["analysis_run_id"] == response.analysis_run_id
        assert result_row["overall_status"] in {"on_track", "attention_needed", "incomplete"}
        assert set(result_row["summary_counts"].keys()) == {
            "reduce",
            "keep",
            "consider_adding",
            "unclassified",
        }
        assert "headline_key" in result_row["summary_display"]
        assert "body_key" in result_row["summary_display"]
        assert isinstance(result_row["classifications"], list)

    @pytest.mark.asyncio
    async def test_analysis_run_snapshot_and_rules_version_are_immutable(
        self,
        live_supabase,
        live_user,
    ):
        session_id = _insert_ocr_session(
            live_supabase,
            user_id=live_user,
            raw_text="Supplement Facts\nVitamin D3 600 IU",
            normalized_result={
                "overall_confidence": 0.91,
                "confidence_level": "high",
                "needs_review": False,
                "ingredients": [],
            },
            overall_confidence=0.91,
            product_type="supplement",
            product_type_confidence=0.9,
            classification_source="keyword_rules_v1",
        )
        await create_supplement_log(
            user_id=live_user,
            request=_make_supplement_request(ocr_session_id=session_id),
            supabase=live_supabase,
        )
        response = await create_analysis_run(
            user_id=live_user,
            supabase=live_supabase,
            rules_version="1.0.0",
        )

        with pytest.raises(Exception, match="analysis_runs.input_snapshot is immutable"):
            (
                live_supabase.table("analysis_runs")
                .update({"input_snapshot": {"tampered": True}})
                .eq("id", response.analysis_run_id)
                .execute()
            )

        with pytest.raises(Exception, match="analysis_runs.rules_version is immutable"):
            (
                live_supabase.table("analysis_runs")
                .update({"rules_version": "9.9.9"})
                .eq("id", response.analysis_run_id)
                .execute()
            )
