"""
Supplement log schemas — POST /v1/supplements/log request/response.

Matches the contract in docs/product/api-contracts.md.
The Pydantic models here are the authoritative Python representation of
the API contract; keep them in sync with the docs.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class NutrientEntryInput(BaseModel):
    """One ingredient within a supplement product."""

    name: str = Field(description="User-confirmed ingredient name")
    quantity: float | None = Field(
        None,
        description="Confirmed numeric quantity. None = unknown; never substitute zero.",
    )
    unit: Literal["mg", "mcg", "IU", "g"] = Field(description="Canonical unit")
    catalog_id: str | None = Field(
        None,
        description="Matched supplements_catalog.id; null if no catalog match",
    )
    match_confidence: float | None = Field(
        None,
        ge=0.0,
        le=1.0,
        description="OCR pipeline fuzzy-match confidence (0–1). Stored immutably.",
    )
    source_text: str | None = Field(
        None,
        description="Verbatim OCR line before normalization. Stored immutably.",
    )


class SupplementLogRequest(BaseModel):
    """
    Request body for POST /v1/supplements/log.

    idempotency_key is strongly recommended for all calls. Without it,
    the mobile app must debounce itself to prevent duplicate saves.
    """

    idempotency_key: str | None = Field(
        None,
        description=(
            "Client-generated UUID, scoped to (user, endpoint). "
            "Prevents duplicate saves on retry. Strongly recommended."
        ),
    )
    ocr_session_id: str | None = Field(
        None,
        description="ocr_sessions.id; session is transitioned to 'reviewed' on success",
    )
    name: str = Field(description="User-confirmed supplement product name")
    frequency: Literal["daily", "twice_daily", "weekly", "as_needed"] | None = Field(
        None,
        description="Intake frequency",
    )
    brand: str | None = Field(
        None,
        max_length=120,
        description="Optional user-entered brand/manufacturer label",
    )
    sku: str | None = Field(
        None,
        max_length=120,
        description="Optional product SKU or store identifier",
    )
    batch_number: str | None = Field(
        None,
        max_length=120,
        description="Optional product lot/batch number",
    )
    time_of_day: str | None = Field(
        None,
        pattern=r"^\d{2}:\d{2}(:\d{2})?$",
        description="Optional intended intake time, HH:MM or HH:MM:SS",
    )
    with_food: bool | None = Field(
        None,
        description="Optional intended intake instruction",
    )
    every_other_day: bool = Field(
        False,
        description="True when intended schedule is every other day",
    )
    notes: str | None = Field(None, description="Free-text user notes")
    source: Literal["ocr", "manual"] = Field(
        description="Entry origin: 'ocr' for label-scan flow, 'manual' for typed entry"
    )
    nutrient_entries: list[NutrientEntryInput] = Field(
        min_length=1,
        description="At least one nutrient entry is required",
    )


class SupplementLogResponse(BaseModel):
    """
    Response body for POST /v1/supplements/log (201 Created).

    nutrient_entry_ids is non-empty on success.
    limitations is empty when fully operational.
    """

    supplement_log_id: str = Field(description="Created supplement_logs.id")
    nutrient_entry_ids: list[str] = Field(
        description="Created nutrient_entries IDs, one per input entry"
    )
    ocr_session_status: str | None = Field(
        None,
        description="'reviewed' if ocr_session_id was provided and transitioned; null otherwise",
    )
    limitations: list[str] = Field(
        default_factory=list,
        description="Active known limitations for this call. Empty when fully operational.",
    )
