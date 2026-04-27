"""
Supplement catalog schemas — GET /v1/supplements/catalog.

CatalogItem mirrors the public.supplements_catalog table enriched by
migration 20260413000500_supplements_catalog_enrichment.sql.
"""

from __future__ import annotations

from pydantic import BaseModel, Field


class CatalogItem(BaseModel):
    """
    One entry in the supplement catalog.

    catalog_id is a deterministic UUID for the 8 core nutrients
    (format: 00000001-0000-0000-0000-00000000000{N}).
    """

    catalog_id: str = Field(description="supplements_catalog.id")
    name: str = Field(description="Canonical supplement name")
    aliases: list[str] = Field(
        default_factory=list,
        description="Alternate names used for OCR matching.",
    )
    category: str | None = Field(
        None,
        description="Supplement category: vitamin | mineral | fatty_acid | etc.",
    )
    unit: str = Field(description="Canonical unit for dosage (mg, IU, mcg, g)")
    duplicate_group: str | None = Field(
        None,
        description=(
            "Canonical group key for duplicate detection. "
            "Entries sharing a group across supplement_logs are flagged as duplicates."
        ),
    )
    timing_key: str | None = Field(
        None,
        description="Locale key for intake timing guidance (e.g. timing.with_food).",
    )
    tags: list[str] = Field(
        default_factory=list,
        description="Searchable keyword tags (e.g. fat-soluble, antioxidant).",
    )
    reference_url: str | None = Field(
        None,
        description="NIH ODS or authoritative reference for this nutrient.",
    )


class CatalogListResponse(BaseModel):
    """GET /v1/supplements/catalog response."""

    items: list[CatalogItem]
    total: int = Field(description="Total number of catalog items returned")
