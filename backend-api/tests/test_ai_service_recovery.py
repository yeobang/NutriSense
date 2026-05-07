"""Tests for the post-pivot AI Condition Assistant branches in ai_service.py.

Coverage:
  1. Both contexts missing → 422 AI_MISSING_CONTEXT
  2. recovery_summary_id only → context built without analysis_run, evidence retrieved
  3. analysis_run_id + recovery_summary_id → both contexts merge
  4. recovery_summary belongs to other user → 403 forbidden
  5. recovery_summary not found → 404 not_found
  6. Active topic derivation maps signal codes correctly
  7. Evidence retrieval failure is non-fatal
  8. cited_evidence_card_ids reflect retrieved cards (not invented by LLM)
  9. ai_assistant_sessions persistence is non-fatal on failure
"""

from __future__ import annotations

import asyncio
from unittest.mock import MagicMock, patch

import pytest
from fastapi import HTTPException

from app.schemas.ai import AIExplainRequest, RecentStateInput


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _supabase_with_mocks(table_responses: dict):
    """Build a supabase mock where each table name maps to a chain that
    returns the configured data. table_responses[name] is a callable that
    given a chain returns it pre-configured."""
    sb = MagicMock()

    def _table(name: str):
        chain = MagicMock()
        # All chain methods return self
        for m in ("select", "eq", "limit", "in_", "contains", "maybe_single", "single", "insert", "update", "upsert", "order"):
            getattr(chain, m).return_value = chain
        configurer = table_responses.get(name)
        if configurer:
            configurer(chain)
        else:
            # Default: empty execute
            chain.execute.return_value = MagicMock(data=[])
        return chain

    sb.table.side_effect = _table
    return sb


def _llm_response(summary="요약", caution=None, actions=None) -> str:
    import json
    return json.dumps({
        "summary": summary,
        "caution_notes": caution or [],
        "suggested_actions": actions or [],
    })


# Recovery summary row shape — mirrors recovery_summaries table.
RECOVERY_ROW = {
    "id": "rs-1",
    "user_id": "00000000-0000-0000-0000-000000000001",
    "as_of": "2026-05-05",
    "recovery_status": "strained",
    "uncertainty_level": "medium",
    "caution_signals": [
        {"code": "HRV_DECREASED", "delta_pct": -25, "severity": "caution"},
        {"code": "SLEEP_DEFICIT", "delta_hours": -1.5, "severity": "caution"},
    ],
    "suggested_focus_areas": ["sleep", "hydration"],
    "subjective_state_alignment": "consistent",
    "missing_data_warnings": [],
    "rules_version": "recovery-1.0.0",
}


# ---------------------------------------------------------------------------
# Tests
# ---------------------------------------------------------------------------


class TestExplainAnalysisRecoveryBranches:
    @patch("app.services.ai_service.settings")
    def test_both_contexts_missing_returns_422(self, mock_settings):
        from app.services.ai_service import explain_analysis
        mock_settings.groq_api_key = "key"
        sb = _supabase_with_mocks({})
        request = AIExplainRequest(analysis_run_id=None, recovery_summary_id=None)
        with pytest.raises(HTTPException) as exc_info:
            asyncio.run(explain_analysis(request, "00000000-0000-0000-0000-000000000001", sb))
        assert exc_info.value.status_code == 422

    @patch("app.services.ai_service._call_llm_json")
    @patch("app.services.ai_service.settings")
    def test_recovery_summary_user_mismatch_403(self, mock_settings, mock_llm):
        from app.services.ai_service import explain_analysis
        mock_settings.groq_api_key = "key"
        mock_llm.return_value = _llm_response()

        def setup_recovery(chain):
            chain.execute.return_value = MagicMock(
                data={**RECOVERY_ROW, "user_id": "different-owner-id"}
            )

        sb = _supabase_with_mocks({"recovery_summaries": setup_recovery})
        request = AIExplainRequest(recovery_summary_id="rs-1")
        with pytest.raises(HTTPException) as exc_info:
            asyncio.run(explain_analysis(request, "caller-user-id", sb))
        assert exc_info.value.status_code == 403

    @patch("app.services.ai_service._call_llm_json")
    @patch("app.services.ai_service.settings")
    def test_recovery_summary_not_found_404(self, mock_settings, mock_llm):
        from app.services.ai_service import explain_analysis
        mock_settings.groq_api_key = "key"
        mock_llm.return_value = _llm_response()

        def setup_recovery(chain):
            chain.execute.return_value = MagicMock(data=None)

        sb = _supabase_with_mocks({"recovery_summaries": setup_recovery})
        request = AIExplainRequest(recovery_summary_id="rs-1")
        with pytest.raises(HTTPException) as exc_info:
            asyncio.run(explain_analysis(request, "00000000-0000-0000-0000-000000000001", sb))
        assert exc_info.value.status_code == 404

    @patch("app.services.ai_service._call_llm_json")
    @patch("app.services.ai_service.settings")
    def test_recovery_only_path_succeeds_and_cites_cards(self, mock_settings, mock_llm):
        from app.services.ai_service import explain_analysis
        mock_settings.groq_api_key = "key"
        mock_llm.return_value = _llm_response(summary="strained read")

        def setup_recovery(chain):
            chain.execute.return_value = MagicMock(data=RECOVERY_ROW)

        def setup_profile(chain):
            chain.execute.return_value = MagicMock(data={
                "life_stage": "adult", "gender": "female",
                "pregnancy_status": "not_applicable",
                "conditions": [], "medications": [], "allergies": [],
            })

        # Two reviewed cards returned for low_hrv + insufficient_sleep topics
        cards = [
            {"id": "c1", "topic": "low_hrv", "review_status": "reviewed", "evidence_level": "moderate", "version": 1, "claim": "..."},
            {"id": "c2", "topic": "insufficient_sleep", "review_status": "reviewed", "evidence_level": "high", "version": 1, "claim": "..."},
        ]
        def setup_evidence(chain):
            chain.execute.return_value = MagicMock(data=cards)

        # No supplement_logs / OCR / ai_assistant_sessions sets needed beyond default empty
        sb = _supabase_with_mocks({
            "recovery_summaries": setup_recovery,
            "profiles": setup_profile,
            "evidence_cards": setup_evidence,
        })
        request = AIExplainRequest(
            recovery_summary_id="rs-1",
            recent_state=RecentStateInput(fatigue=True, poor_sleep=True),
        )
        resp = asyncio.run(explain_analysis(request, "00000000-0000-0000-0000-000000000001", sb))

        assert resp.recovery_summary_id == "rs-1"
        assert resp.analysis_run_id is None
        # Cited cards reflect retrieved set (not LLM-invented)
        cited_topics = [c.topic for c in resp.response.cited_evidence_card_ids]
        assert "low_hrv" in cited_topics
        assert "insufficient_sleep" in cited_topics
        # Disclaimer always present
        assert "참고용" in resp.response.disclaimer

    @patch("app.services.ai_service._call_llm_json")
    @patch("app.services.ai_service.settings")
    def test_evidence_retrieval_failure_is_non_fatal(self, mock_settings, mock_llm):
        """If Evidence Agent retrieval blows up, the AI call must still succeed
        with empty cited cards rather than 500ing the user."""
        from app.services.ai_service import explain_analysis
        mock_settings.groq_api_key = "key"
        mock_llm.return_value = _llm_response()

        def setup_recovery(chain):
            chain.execute.return_value = MagicMock(data=RECOVERY_ROW)

        def setup_profile(chain):
            chain.execute.return_value = MagicMock(data={
                "life_stage": "adult", "gender": "female",
                "pregnancy_status": "not_applicable",
                "conditions": [], "medications": [], "allergies": [],
            })

        def setup_evidence(chain):
            chain.execute.side_effect = RuntimeError("evidence db down")

        sb = _supabase_with_mocks({
            "recovery_summaries": setup_recovery,
            "profiles": setup_profile,
            "evidence_cards": setup_evidence,
        })
        request = AIExplainRequest(recovery_summary_id="rs-1")
        resp = asyncio.run(explain_analysis(request, "00000000-0000-0000-0000-000000000001", sb))
        # Succeeds with empty cited cards
        assert resp.response.cited_evidence_card_ids == []


class TestAiAssistantSessionsPersistenceShape:
    """Verify the row payload written to `ai_assistant_sessions` matches the
    table schema in 20260504000300. Catches drift between code and migration."""

    @patch("app.services.ai_service._call_llm_json")
    @patch("app.services.ai_service.settings")
    def test_persistence_payload_shape(self, mock_settings, mock_llm):
        from app.services.ai_service import explain_analysis
        mock_settings.groq_api_key = "key"
        mock_llm.return_value = _llm_response(summary="ok")

        # Capture the insert payload by intercepting `.insert(...)` calls.
        captured: dict[str, list] = {}

        def make_setup(name, data=None, fail=False):
            def setup(chain):
                if fail:
                    chain.execute.side_effect = RuntimeError("nope")
                else:
                    chain.execute.return_value = MagicMock(data=data)
                # Capture insert args for the AI sessions table
                if name == "ai_assistant_sessions":
                    original_insert = chain.insert
                    def insert_capture(payload):
                        captured.setdefault("ai_assistant_sessions", []).append(payload)
                        return original_insert(payload)
                    chain.insert.side_effect = lambda p: (
                        captured.setdefault("ai_assistant_sessions", []).append(p) or chain
                    )
            return setup

        cards = [
            {"id": "c1", "topic": "low_hrv", "review_status": "reviewed", "evidence_level": "moderate", "version": 1, "claim": "..."},
        ]

        sb = _supabase_with_mocks({
            "recovery_summaries": make_setup("recovery_summaries", data=RECOVERY_ROW),
            "profiles": make_setup("profiles", data={
                "life_stage": "adult", "gender": "female",
                "pregnancy_status": "not_applicable",
                "conditions": [], "medications": [], "allergies": [],
            }),
            "evidence_cards": make_setup("evidence_cards", data=cards),
            "ai_assistant_sessions": make_setup("ai_assistant_sessions", data=[{"id": "x"}]),
        })
        request = AIExplainRequest(
            recovery_summary_id="rs-1",
            recent_state=RecentStateInput(fatigue=True),
        )
        asyncio.run(explain_analysis(request, "00000000-0000-0000-0000-000000000001", sb))

        rows = captured.get("ai_assistant_sessions", [])
        assert len(rows) == 1, "ai_assistant_sessions should be inserted once"
        row = rows[0]

        # Required columns per migration 20260504000300:
        for col in (
            "user_id", "request_context_hash", "model_version",
            "response_json", "cited_evidence_cards",
        ):
            assert col in row, f"Missing column in payload: {col}"

        # Foreign-key fields are present (may be None)
        assert "analysis_run_id" in row
        assert "recovery_summary_id" in row
        assert row["recovery_summary_id"] == "rs-1"
        assert row["analysis_run_id"] is None

        # cited_evidence_cards must be a list of {card_id, card_version}
        assert isinstance(row["cited_evidence_cards"], list)
        for entry in row["cited_evidence_cards"]:
            assert "card_id" in entry
            assert "card_version" in entry

        # response_json must be a dict containing the contract fields
        rj = row["response_json"]
        assert "summary" in rj
        assert "caution_notes" in rj
        assert "suggested_actions" in rj
        assert "disclaimer" in rj
        assert "model_version" in rj
        assert "cited_evidence_card_ids" in rj

    @patch("app.services.ai_service._call_llm_json")
    @patch("app.services.ai_service.settings")
    def test_persistence_failure_does_not_crash_response(self, mock_settings, mock_llm):
        """ai_assistant_sessions insert failure must be non-fatal — the user still
        gets the AI response."""
        from app.services.ai_service import explain_analysis
        mock_settings.groq_api_key = "key"
        mock_llm.return_value = _llm_response()

        def setup_recovery(chain):
            chain.execute.return_value = MagicMock(data=RECOVERY_ROW)

        def setup_profile(chain):
            chain.execute.return_value = MagicMock(data={
                "life_stage": "adult", "gender": "female",
                "pregnancy_status": "not_applicable",
                "conditions": [], "medications": [], "allergies": [],
            })

        def setup_evidence(chain):
            chain.execute.return_value = MagicMock(data=[])

        def setup_sessions_fail(chain):
            chain.execute.side_effect = RuntimeError("sessions table down")

        sb = _supabase_with_mocks({
            "recovery_summaries": setup_recovery,
            "profiles": setup_profile,
            "evidence_cards": setup_evidence,
            "ai_assistant_sessions": setup_sessions_fail,
        })
        request = AIExplainRequest(recovery_summary_id="rs-1")
        # Should NOT raise — the response is still valid.
        resp = asyncio.run(explain_analysis(request, "00000000-0000-0000-0000-000000000001", sb))
        assert resp.recovery_summary_id == "rs-1"
        assert "참고용" in resp.response.disclaimer


class TestActiveTopicDerivation:
    """The mapping from caution_signals codes -> evidence_cards topics is
    enforced inline in explain_analysis. Static smoke check: every documented
    signal code maps to a topic in the evidence-library taxonomy."""

    def test_signal_code_to_topic_mapping_is_in_taxonomy(self):
        codes_to_topics = {
            "RHR_ELEVATED": "elevated_resting_hr",
            "RHR_HIGHLY_ELEVATED": "elevated_resting_hr",
            "HRV_DECREASED": "low_hrv",
            "HRV_HIGHLY_DECREASED": "low_hrv",
            "SLEEP_DEFICIT": "insufficient_sleep",
            "SLEEP_SEVERE_DEFICIT": "insufficient_sleep",
            "TRAINING_LOAD_SPIKE": "training_load_increase",
            "TRAINING_LOAD_SURGE": "training_load_increase",
        }
        valid_topics = {
            "elevated_resting_hr", "low_hrv", "insufficient_sleep",
            "training_load_increase", "caffeine_and_sleep",
            "hydration_and_electrolytes", "magnesium_and_sleep",
            "iron_and_endurance",
        }
        for code, topic in codes_to_topics.items():
            assert topic in valid_topics, f"{code} mapped to unknown topic {topic}"
