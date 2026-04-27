"""
Product classification models.

A classification pass runs before nutrient analysis to determine whether
the scanned text belongs to a supplement, medicine, food product, or is
unrecognised. Only supplements proceed to analysis.

ProductType values:
  supplement  — dietary/health supplement (건강기능식품, vitamin labels, etc.)
  medicine    — OTC or Rx drug (의약품 labels)
  food        — packaged food with nutrition facts panel (영양정보)
  unknown     — insufficient signal to classify

ClassificationResult is the output of product_classifier.classify_product().
It is intentionally separate from nutrient analysis results and stored
independently so the gate decision is auditable.
"""

from __future__ import annotations

from enum import Enum
from typing import List

from pydantic import BaseModel, Field


class ProductType(str, Enum):
    supplement = "supplement"
    medicine = "medicine"
    food = "food"
    unknown = "unknown"


class ClassificationResult(BaseModel):
    """
    Output of product_classifier.classify_product().

    Fields
    ------
    product_type        Detected category — supplement | medicine | food | unknown
    confidence          0.0–1.0. 0.9 = strong keyword match; 0.5 = fallback
    reason              Human-readable audit string (English). Not user-facing.
    matched_keywords    Exact keywords found in the text that drove the decision.
    classification_source  Always "keyword_rules_v1" for this implementation.
    """

    product_type: ProductType
    confidence: float = Field(ge=0.0, le=1.0)
    reason: str
    matched_keywords: List[str] = Field(default_factory=list)
    classification_source: str = "keyword_rules_v1"
