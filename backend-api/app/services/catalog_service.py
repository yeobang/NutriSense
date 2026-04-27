"""
Catalog service — GET /v1/supplements/catalog.

Returns the supplement catalog from public.supplements_catalog.
The 8 core nutrients are seeded by migration
20260413000500_supplements_catalog_enrichment.sql and use deterministic
UUIDs (00000001-0000-0000-0000-00000000000{N}).

Query parameters:
  category  — filter by category (vitamin, mineral, fatty_acid, …)
  q         — full-text or substring search on name + aliases (client-side
              for now; DB GIN index exists for future server-side upgrade)

NOTE: The catalog is a public reference table — no user_id scoping needed.
RLS is not enabled on supplements_catalog; service_role reads it freely.
"""

from __future__ import annotations

import logging

from supabase import Client

from app.core.errors import internal_error
from app.schemas.catalog import CatalogItem, CatalogListResponse

logger = logging.getLogger(__name__)


async def get_catalog(
    supabase: Client,
    *,
    category: str | None = None,
    q: str | None = None,
) -> CatalogListResponse:
    """
    Fetch the supplement catalog.

    Args:
        category: if provided, filters to rows matching supplements_catalog.category.
        q: if provided, filters to rows where name ilike '%q%' (simple substring).
           Full-text via GIN index is available in DB but not exposed here yet.

    Raises:
        500  INTERNAL — DB error
    """
    try:
        query = supabase.table("supplements_catalog").select(
            "id, name, aliases, category, unit, duplicate_group, "
            "timing_key, tags, reference_url"
        )

        if category:
            query = query.eq("category", category)

        if q:
            # Simple ilike search. The GIN index on name+aliases handles
            # full-text — this uses the plain index for substring matching.
            query = query.ilike("name", f"%{q}%")

        # Order deterministically for consistent pagination.
        query = query.order("name")

        resp = query.execute()
    except Exception as exc:
        logger.error("get_catalog DB error: %s", exc)
        raise internal_error("Failed to fetch supplement catalog")

    items: list[CatalogItem] = []
    for row in resp.data or []:
        items.append(
            CatalogItem(
                catalog_id=row["id"],
                name=row["name"],
                aliases=row.get("aliases") or [],
                category=row.get("category"),
                unit=row.get("unit") or "mg",
                duplicate_group=row.get("duplicate_group"),
                timing_key=row.get("timing_key"),
                tags=row.get("tags") or [],
                reference_url=row.get("reference_url"),
            )
        )

    return CatalogListResponse(items=items, total=len(items))
