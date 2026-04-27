from __future__ import annotations

import uuid
from enum import Enum
from typing import Optional
from pydantic import BaseModel, Field, field_validator

from app.models.classification import ClassificationResult, ProductType


class ConfidenceLevel(str, Enum):
    high = "high"        # >= OCR_HIGH_CONFIDENCE_THRESHOLD
    medium = "medium"    # OCR_LOW_CONFIDENCE_THRESHOLD <= x < OCR_HIGH_CONFIDENCE_THRESHOLD
    low = "low"          # < OCR_LOW_CONFIDENCE_THRESHOLD


class NormalizedIngredient(BaseModel):
    original_text: str = Field(description="Raw string from OCR before any normalization")
    name: str = Field(description="Cleaned, normalized ingredient name")
    quantity: Optional[float] = Field(None, description="Numeric quantity, None if unparseable")
    unit: Optional[str] = Field(None, description="Canonical unit: mg | mcg | IU | g | unknown")
    catalog_id: Optional[str] = Field(None, description="Matched supplements_catalog.id, None if unmatched")
    match_confidence: float = Field(ge=0.0, le=1.0, description="Fuzzy match confidence for catalog lookup")
    needs_review: bool = Field(description="True when match_confidence is below the low threshold")


class OCRNormalizeRequest(BaseModel):
    image_url: str = Field(description="Signed Supabase Storage URL for the supplement label image")
    ocr_session_id: str = Field(description="ocr_sessions.id (UUID) — used to update status after processing")

    @field_validator("ocr_session_id")
    @classmethod
    def validate_uuid(cls, v: str) -> str:
        try:
            uuid.UUID(v)
        except ValueError:
            raise ValueError("ocr_session_id must be a valid UUID")
        return v

    @field_validator("image_url")
    @classmethod
    def validate_image_url(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("image_url must not be empty")
        if not (v.startswith("https://") or v.startswith("http://")):
            raise ValueError("image_url must be an http/https URL")
        return v


class OCRNormalizeResponse(BaseModel):
    ocr_session_id: str
    overall_confidence: float = Field(ge=0.0, le=1.0, description="Mean symbol confidence from Vision API")
    confidence_level: ConfidenceLevel
    ingredients: list[NormalizedIngredient]
    raw_text: str = Field(description="Full raw text returned by Vision API (for audit / retake context)")
    needs_review: bool = Field(
        description="True when overall_confidence < OCR_LOW_CONFIDENCE_THRESHOLD or any ingredient needs review"
    )
    # Classification — added when product_classifier runs after OCR normalization.
    # None when classification was not attempted (e.g. test/legacy paths).
    product_type: Optional[ProductType] = Field(
        None,
        description="Detected product category (supplement | medicine | food | unknown)",
    )
    product_type_confidence: Optional[float] = Field(
        None,
        ge=0.0,
        le=1.0,
        description="Classifier confidence for product_type",
    )
    classification_source: Optional[str] = Field(
        None,
        description="Classifier implementation ID — always 'keyword_rules_v1' for now",
    )
