"""
Deterministic product classifier — classify_product(text) -> ClassificationResult.

Strategy: keyword matching with priority ordering.
  medicine > supplement > food > unknown

Priority rationale:
  Medicine takes top priority because misclassifying a drug as a supplement
  would allow the analysis engine to run on pharmaceutical text — a safety
  risk. If ANY medicine keyword is found, the product is medicine regardless
  of supplement keywords also present (e.g. a medicine that mentions mg dosage).

Confidence tiers:
  0.9  — strong: ≥2 strong keywords or 1 exclusive keyword matched
  0.7  — weak:   exactly 1 keyword matched
  0.5  — fallback: no keywords matched (product_type = unknown)

Classification source: "keyword_rules_v1"
  Version this identifier any time keyword lists are changed materially.

Limitations (intentional, provisional):
  - Korean-only keywords; English supplement labels will likely classify as
    unknown unless they contain unit strings (mg, mcg, IU).
  - No ML; no semantic analysis; no label structure understanding.
  - DUPLICATE keyword hits (e.g. 'mg' appearing in medicine) are not distinguished
    from supplement use — medicine priority guard prevents misclassification.
"""

from __future__ import annotations

import logging
from typing import List, Tuple

from app.models.classification import ClassificationResult, ProductType

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Keyword definitions
#
# Each entry is (keyword, weight).
# weight=2 → strong keyword (contributes to reaching strong-match threshold)
# weight=1 → standard keyword
# ---------------------------------------------------------------------------

_MEDICINE_KEYWORDS: List[Tuple[str, int]] = [
    ("의약품", 2),
    ("일반의약품", 2),
    ("전문의약품", 2),
    ("효능효과", 2),
    ("용법용량", 2),
    ("약국", 1),
    ("처방전", 2),
    ("부작용", 1),
    ("주의사항", 1),
    ("복용법", 1),
]

_SUPPLEMENT_KEYWORDS: List[Tuple[str, int]] = [
    ("건강기능식품", 2),
    ("영양제", 2),
    ("비타민", 2),
    ("1일 섭취량", 2),
    ("일일권장섭취량", 2),
    ("mg", 1),
    ("mcg", 1),
    ("IU", 1),
    ("μg", 1),
    ("dietary supplement", 2),
    ("supplement facts", 2),
    ("serving size", 1),
    ("servings per container", 1),
    ("minerals", 1),
    ("omega", 1),
    ("calcium", 1),
    ("magnesium", 1),
    ("zinc", 1),
    ("iron", 1),
]

_FOOD_KEYWORDS: List[Tuple[str, int]] = [
    ("영양정보", 2),
    ("탄수화물", 2),
    ("당류", 2),
    ("열량", 2),
    ("kcal", 2),
    ("식품유형", 2),
    ("나트륨", 1),
    ("포화지방", 1),
    ("단백질", 1),
    ("nutrition facts", 2),
    ("calories", 1),
    ("total fat", 1),
    ("carbohydrate", 1),
    ("sugars", 1),
    ("sodium", 1),
]

# Confidence thresholds
_STRONG_WEIGHT_THRESHOLD = 2   # total weight >= this → confidence 0.9
_WEAK_WEIGHT_THRESHOLD = 1     # total weight >= this → confidence 0.7
_FALLBACK_CONFIDENCE = 0.5


def _score_keywords(text_lower: str, keyword_list: List[Tuple[str, int]]) -> Tuple[int, List[str]]:
    """Return (total_weight, matched_keywords) for a keyword list against lowercase text."""
    total = 0
    matched: List[str] = []
    for kw, weight in keyword_list:
        if kw.lower() in text_lower:
            total += weight
            matched.append(kw)
    return total, matched


def classify_product(text: str) -> ClassificationResult:
    """
    Classify the product type of a scanned label from its raw OCR text.

    Args:
        text: Raw or lightly cleaned OCR text from the label.

    Returns:
        ClassificationResult with product_type, confidence, reason, matched_keywords.

    Priority order: medicine > supplement > food > unknown
    """
    text_lower = text.lower()

    medicine_weight, medicine_kws = _score_keywords(text_lower, _MEDICINE_KEYWORDS)
    supplement_weight, supplement_kws = _score_keywords(text_lower, _SUPPLEMENT_KEYWORDS)
    food_weight, food_kws = _score_keywords(text_lower, _FOOD_KEYWORDS)

    def _confidence(weight: int) -> float:
        if weight >= _STRONG_WEIGHT_THRESHOLD:
            return 0.9
        if weight >= _WEAK_WEIGHT_THRESHOLD:
            return 0.7
        return _FALLBACK_CONFIDENCE

    logger.debug(
        "classify_product: medicine_w=%d supplement_w=%d food_w=%d",
        medicine_weight,
        supplement_weight,
        food_weight,
    )

    # Priority 1: medicine — highest safety concern, wins regardless of other matches
    if medicine_weight >= _WEAK_WEIGHT_THRESHOLD:
        return ClassificationResult(
            product_type=ProductType.medicine,
            confidence=_confidence(medicine_weight),
            reason=(
                f"Medicine keywords matched (weight={medicine_weight}). "
                "Medicine takes priority over all other categories."
            ),
            matched_keywords=medicine_kws,
        )

    # Priority 2: supplement
    if supplement_weight >= _WEAK_WEIGHT_THRESHOLD:
        return ClassificationResult(
            product_type=ProductType.supplement,
            confidence=_confidence(supplement_weight),
            reason=f"Supplement keywords matched (weight={supplement_weight}).",
            matched_keywords=supplement_kws,
        )

    # Priority 3: food
    if food_weight >= _WEAK_WEIGHT_THRESHOLD:
        return ClassificationResult(
            product_type=ProductType.food,
            confidence=_confidence(food_weight),
            reason=f"Food keywords matched (weight={food_weight}).",
            matched_keywords=food_kws,
        )

    # Fallback: unknown
    return ClassificationResult(
        product_type=ProductType.unknown,
        confidence=_FALLBACK_CONFIDENCE,
        reason="No recognisable product-type keywords found.",
        matched_keywords=[],
    )
