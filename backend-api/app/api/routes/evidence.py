"""Evidence Library routes.

  GET /v1/evidence/cards         — list reviewed evidence cards (topic filter)
  GET /v1/evidence/cards/{id}    — fetch one reviewed card by id

Business logic lives in `app.services.evidence_service`. These handlers are
thin: validate, delegate, shape.
"""

from __future__ import annotations

import logging
from typing import Optional

from fastapi import APIRouter, HTTPException, Query, status

from app.core.auth import CurrentUserId
from app.core.errors import not_found
from app.core.supabase import get_supabase
from app.services.evidence_service import fetch_by_topics, retrieve_for_context
from app.schemas.recovery import EvidenceCardRef

logger = logging.getLogger(__name__)

router = APIRouter(tags=["evidence"])


class EvidenceCardsResponse:
    pass  # replaced by inline dict — see route below


@router.get(
    "/evidence/cards",
    status_code=status.HTTP_200_OK,
    summary="List reviewed evidence cards, optionally filtered by topic",
    responses={
        401: {"description": "Missing or invalid JWT"},
    },
)
async def list_evidence_cards(
    user_id: CurrentUserId,
    topics: Optional[str] = Query(
        None,
        description="Comma-separated topic slugs to filter by (e.g. 'low_hrv,magnesium_and_sleep'). "
                    "Omit to return the most recent reviewed cards across all topics.",
    ),
) -> dict:
    """Return reviewed evidence cards.

    When `topics` is supplied the response is ordered by topic-list position so
    the most-relevant card per engine signal lands first — same ordering as the
    home-tab's `evidence_cards` array. When `topics` is omitted the service
    returns up to 12 recent cards across all topics.
    """
    sb = get_supabase()
    topic_list: list[str] = (
        [t.strip() for t in topics.split(",") if t.strip()] if topics else []
    )

    if topic_list:
        raw = fetch_by_topics(topics=topic_list, supabase=sb, limit=12)
    else:
        # retrieve_for_context guards against empty topics and returns [].
        # For the no-filter "recent cards" case we query directly.
        try:
            resp = (
                sb.table("evidence_cards")
                .select("*")
                .eq("review_status", "reviewed")
                .order("created_at", desc=True)
                .limit(12)
                .execute()
            )
            raw = resp.data or []
        except Exception as exc:
            logger.error("evidence cards list failed: %s", exc)
            raw = []

    cards = [_to_ref(c) for c in raw]
    return {"cards": [c.model_dump() for c in cards], "total": len(cards)}


@router.get(
    "/evidence/cards/{card_id}",
    status_code=status.HTTP_200_OK,
    summary="Fetch one reviewed evidence card by id",
    responses={
        401: {"description": "Missing or invalid JWT"},
        404: {"description": "Card not found or not reviewed"},
    },
)
async def get_evidence_card(card_id: str, user_id: CurrentUserId) -> dict:
    """Return a single reviewed evidence card."""
    sb = get_supabase()
    try:
        resp = (
            sb.table("evidence_cards")
            .select("*")
            .eq("id", card_id)
            .eq("review_status", "reviewed")
            .limit(1)
            .execute()
        )
    except Exception as exc:
        logger.error("evidence card fetch failed id=%s: %s", card_id, exc)
        raise HTTPException(status_code=500, detail={"error": {"code": "INTERNAL_ERROR", "message": "Failed to fetch evidence card", "details": {}}})

    if not resp.data:
        raise not_found("evidence_card", card_id)

    return _to_ref(resp.data[0]).model_dump()


def _to_ref(row: dict) -> EvidenceCardRef:
    return EvidenceCardRef(
        id=str(row["id"]),
        topic=row.get("topic", ""),
        claim=row.get("claim", ""),
        evidence_level=row.get("evidence_level", "low"),
        source_type=row.get("source_type", "internal_curation"),
        supplement_note=row.get("supplement_note"),
        related_metrics=row.get("related_metrics") or [],
        recommended_response=row.get("recommended_response") or [],
    )
