"""Evidence Library service — author + retrieve evidence cards.

The Evidence Agent (`.claude/agents/evidence-agent.md`) owns this module.
Retrieval is the runtime path: AI Condition Assistant asks for cards relevant
to the active topics + supplements + user constraints, and we return only
`review_status = 'reviewed'` rows.

Authoring helpers live here too; in production those go through human review,
this service just enforces the schema-shape contract.
"""

from __future__ import annotations

import logging
import uuid
from typing import Optional

from supabase import Client

from app.core.errors import internal_error

logger = logging.getLogger(__name__)


def retrieve_for_context(
    *,
    active_topics: list[str],
    active_supplement_canonical_ids: Optional[list[str]] = None,
    medications: Optional[list[str]] = None,
    pregnancy: bool = False,
    supabase: Client,
    limit: int = 12,
) -> list[dict]:
    """Return reviewed evidence cards relevant to the requested context.

    Filtering rules:
      - `review_status = 'reviewed'` is mandatory (RLS enforces this for
        authenticated reads, but we also filter explicitly to be safe with
        service_role).
      - Cards whose topic is in `active_topics` are returned.
      - When `active_supplement_canonical_ids` is provided, cards whose
        related_metrics array intersects those ids are also included.
      - Caller-side keyword caution (medications, pregnancy) does NOT change
        the retrieval set here — it is applied in the AI prompt assembly.
    """
    if not active_topics and not active_supplement_canonical_ids:
        return []

    try:
        query = (
            supabase.table("evidence_cards")
            .select("*")
            .eq("review_status", "reviewed")
        )
        if active_topics:
            # Supabase / PostgREST `in` filter
            query = query.in_("topic", active_topics)
        cards = (query.limit(limit).execute().data) or []
    except Exception as exc:
        logger.error("evidence retrieval failed: %s", exc)
        raise internal_error("Failed to retrieve evidence cards")

    # When supplement ids are provided, also fetch cards whose
    # related_metrics overlap. We do this as a second query because PostgREST
    # JSONB array intersection isn't trivially expressible in a single .or_().
    if active_supplement_canonical_ids:
        try:
            supplement_cards = (
                supabase.table("evidence_cards")
                .select("*")
                .eq("review_status", "reviewed")
                .contains("related_metrics", active_supplement_canonical_ids)
                .limit(limit)
                .execute()
                .data
            ) or []
        except Exception:
            supplement_cards = []
        # Dedupe by id; topic-matched cards retain priority order.
        seen = {c["id"] for c in cards}
        for c in supplement_cards:
            if c["id"] not in seen:
                cards.append(c)
                seen.add(c["id"])

    return cards


def fetch_by_topics(
    *,
    topics: list[str],
    supabase: Client,
    limit: int = 12,
) -> list[dict]:
    """Topic-only retrieval — returns reviewed cards whose `topic` is in the
    list, deduped, in `topics` order. Thin wrapper around `retrieve_for_context`
    for the recovery → evidence orchestration path where supplement / medication
    filtering happens upstream (or not at all).

    Returns [] for empty input — callers can pass the engine's
    `suggested_evidence_topics` directly without an outer guard.
    """
    if not topics:
        return []
    cards = retrieve_for_context(
        active_topics=topics,
        supabase=supabase,
        limit=limit,
    )
    # retrieve_for_context returns rows in DB order; re-rank to match the
    # engine's topic order so the most-relevant card per signal lands first.
    by_topic: dict[str, list[dict]] = {t: [] for t in topics}
    for c in cards:
        t = c.get("topic")
        if t in by_topic:
            by_topic[t].append(c)
    ordered: list[dict] = []
    seen: set[str] = set()
    for t in topics:
        for c in by_topic.get(t, []):
            if c["id"] not in seen:
                ordered.append(c)
                seen.add(c["id"])
    return ordered


def insert_card_draft(
    *,
    topic: str,
    claim: str,
    related_metrics: list[str],
    recommended_response: list[str],
    supplement_note: Optional[str],
    evidence_level: str,
    source_type: str,
    source_references: list[dict],
    supabase: Client,
    authored_by: Optional[str] = None,
) -> str:
    """Insert a fresh draft card. Returns the new card id.

    `review_status` is forced to `draft` here regardless of caller — promotion
    to `reviewed` only happens through the Pharmacist Review queue.
    """
    payload = {
        "id": str(uuid.uuid4()),
        "topic": topic,
        "related_metrics": related_metrics,
        "claim": claim,
        "recommended_response": recommended_response,
        "supplement_note": supplement_note,
        "evidence_level": evidence_level,
        "source_type": source_type,
        "source_references": source_references,
        "review_status": "draft",
        "authored_by": authored_by,
        "version": 1,
    }
    try:
        resp = supabase.table("evidence_cards").insert(payload).execute()
    except Exception as exc:
        logger.error("evidence card insert failed: %s", exc)
        raise internal_error("Failed to insert evidence card")
    if not resp.data:
        raise internal_error("Evidence card insert returned no data")
    return (resp.data[0] if isinstance(resp.data, list) else resp.data)["id"]
