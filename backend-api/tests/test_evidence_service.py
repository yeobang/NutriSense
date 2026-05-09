"""Unit tests for app.services.evidence_service.

Coverage:
  1. Empty inputs (no topics, no supplement ids) → empty list
  2. Topics provided → only `reviewed` cards returned
  3. Supplement ids provided → second-pass query merges with topic results, deduped
  4. Both empty → no DB call
  5. DB exception → wrapped as internal_error
  6. insert_card_draft enforces review_status='draft' even if caller asks otherwise
"""

from __future__ import annotations

from unittest.mock import MagicMock, patch

import pytest
from fastapi import HTTPException

from app.services.evidence_service import fetch_by_topics, insert_card_draft, retrieve_for_context


def _query_chain(execute_data):
    """Build a mock supabase chainable query that returns execute_data."""
    chain = MagicMock()
    # All chain methods return self
    chain.select.return_value = chain
    chain.eq.return_value = chain
    chain.in_.return_value = chain
    chain.contains.return_value = chain
    chain.limit.return_value = chain
    # Final execute returns the data
    chain.execute.return_value = MagicMock(data=execute_data)
    return chain


def _supabase_for_table(table_chain):
    sb = MagicMock()
    sb.table.return_value = table_chain
    return sb


class TestRetrieveForContext:
    def test_empty_inputs_short_circuits_with_no_query(self):
        sb = MagicMock()
        result = retrieve_for_context(
            active_topics=[],
            active_supplement_canonical_ids=None,
            supabase=sb,
        )
        assert result == []
        sb.table.assert_not_called()

    def test_topics_returns_reviewed_cards(self):
        cards = [
            {"id": "c1", "topic": "low_hrv", "review_status": "reviewed"},
            {"id": "c2", "topic": "insufficient_sleep", "review_status": "reviewed"},
        ]
        chain = _query_chain(cards)
        sb = _supabase_for_table(chain)

        result = retrieve_for_context(
            active_topics=["low_hrv", "insufficient_sleep"],
            active_supplement_canonical_ids=None,
            supabase=sb,
        )

        assert result == cards
        # Verify reviewed-only filter was applied
        chain.eq.assert_any_call("review_status", "reviewed")
        chain.in_.assert_called_once_with("topic", ["low_hrv", "insufficient_sleep"])

    def test_supplement_ids_dedupes_against_topic_cards(self):
        topic_cards = [
            {"id": "c1", "topic": "low_hrv", "review_status": "reviewed"},
        ]
        supplement_cards = [
            {"id": "c1", "topic": "low_hrv", "review_status": "reviewed"},  # duplicate
            {"id": "c2", "topic": "magnesium_and_sleep", "review_status": "reviewed"},
        ]

        # Two consecutive table() calls each return chains that resolve to
        # different data on .execute().
        chain_topic = _query_chain(topic_cards)
        chain_supp = _query_chain(supplement_cards)
        sb = MagicMock()
        sb.table.side_effect = [chain_topic, chain_supp]

        result = retrieve_for_context(
            active_topics=["low_hrv"],
            active_supplement_canonical_ids=["sup-1"],
            supabase=sb,
        )

        ids = [c["id"] for c in result]
        assert ids == ["c1", "c2"]  # c1 not duplicated
        chain_supp.contains.assert_called_once_with("related_metrics", ["sup-1"])

    def test_supplement_only_runs_both_queries_returns_list(self):
        # Topic-side query runs without .in_() filter (returns all reviewed),
        # then supplement-side adds via .contains(). Sanity: result is a list.
        topic_cards = [{"id": "topic-c1", "topic": "x", "review_status": "reviewed"}]
        supp_cards = [{"id": "sup-c1", "topic": "magnesium_and_sleep", "review_status": "reviewed"}]
        chain_topic = _query_chain(topic_cards)
        chain_supp = _query_chain(supp_cards)
        sb = MagicMock()
        sb.table.side_effect = [chain_topic, chain_supp]

        result = retrieve_for_context(
            active_topics=[],
            active_supplement_canonical_ids=["sup-1"],
            supabase=sb,
        )
        assert isinstance(result, list)
        ids = [c["id"] for c in result]
        assert "sup-c1" in ids

    def test_db_exception_wraps_as_internal_error(self):
        chain = MagicMock()
        chain.select.return_value = chain
        chain.eq.return_value = chain
        chain.in_.return_value = chain
        chain.limit.return_value = chain
        chain.execute.side_effect = RuntimeError("boom")
        sb = _supabase_for_table(chain)

        with pytest.raises(HTTPException) as exc_info:
            retrieve_for_context(
                active_topics=["low_hrv"],
                active_supplement_canonical_ids=None,
                supabase=sb,
            )
        assert exc_info.value.status_code == 500


class TestInsertCardDraft:
    def test_insert_forces_draft_status(self):
        chain = MagicMock()
        chain.insert.return_value = chain
        chain.execute.return_value = MagicMock(data=[{"id": "new-card-id"}])
        sb = _supabase_for_table(chain)

        new_id = insert_card_draft(
            topic="low_hrv",
            claim="A claim.",
            related_metrics=["hrv_sdnn_ms"],
            recommended_response=["review_sleep"],
            supplement_note=None,
            evidence_level="moderate",
            source_type="expert_summary",
            source_references=[{"label": "test", "url": "https://x"}],
            supabase=sb,
        )

        assert new_id == "new-card-id"
        # Verify the inserted payload had review_status='draft' regardless
        insert_args = chain.insert.call_args[0][0]
        assert insert_args["review_status"] == "draft"
        assert insert_args["version"] == 1
        assert insert_args["topic"] == "low_hrv"


class TestFetchByTopics:
    def test_empty_topics_short_circuits(self):
        sb = MagicMock()
        result = fetch_by_topics(topics=[], supabase=sb)
        assert result == []
        sb.table.assert_not_called()

    def test_returns_cards_in_engine_topic_order(self):
        # DB returns rows in arbitrary order; we re-rank to match the topic
        # priority the engine emitted. This is what makes the most-relevant
        # card per signal land first on the daily recovery card.
        rows = [
            {"id": "c-mag", "topic": "magnesium_and_sleep", "review_status": "reviewed"},
            {"id": "c-rhr", "topic": "elevated_resting_hr", "review_status": "reviewed"},
            {"id": "c-hrv", "topic": "low_hrv", "review_status": "reviewed"},
        ]
        chain = _query_chain(rows)
        sb = _supabase_for_table(chain)

        result = fetch_by_topics(
            topics=["elevated_resting_hr", "low_hrv", "magnesium_and_sleep"],
            supabase=sb,
        )
        assert [c["id"] for c in result] == ["c-rhr", "c-hrv", "c-mag"]

    def test_dedupes_cards_appearing_under_multiple_topics(self):
        # Same card id surfaced twice (duplicate row from DB) — only one in result.
        rows = [
            {"id": "c-1", "topic": "low_hrv", "review_status": "reviewed"},
            {"id": "c-1", "topic": "low_hrv", "review_status": "reviewed"},
        ]
        chain = _query_chain(rows)
        sb = _supabase_for_table(chain)
        result = fetch_by_topics(topics=["low_hrv"], supabase=sb)
        assert len(result) == 1

    def test_unknown_topics_yield_empty(self):
        # Topics with no matching reviewed content → empty result, no crash.
        chain = _query_chain([])
        sb = _supabase_for_table(chain)
        result = fetch_by_topics(topics=["topic_that_does_not_exist"], supabase=sb)
        assert result == []
