"""
LLM-based OCR normalizer — Stage 2 (Parsing Agent).

Uses Claude Haiku to extract structured ingredient data from noisy OCR text.
Handles multilingual labels (Korean, English, Japanese, Chinese) and common
OCR artifacts that regex cannot reliably fix:
  - Stray dots:       "니푸록사지드(KP).\n.200mg"  →  name="니푸록사지드", qty=200, unit="mg"
  - Split lines:      "비타민 C\n1,000 mg"         →  name="비타민 C", qty=1000, unit="mg"
  - Merged tokens:    "비타민C1000mg"              →  name="비타민 C", qty=1000, unit="mg"
  - Korean units:     "200 밀리그램"               →  qty=200, unit="mg"
  - Parenthetical:    "아연 (Zinc Gluconate) 10mg" →  name="아연", qty=10, unit="mg"

WHY HAIKU:
  This is a structured extraction task, not reasoning. Haiku is fast (~1–2 s),
  cheap (~$0.001 per label), and accurate enough for ingredient parsing.
  The regex pipeline remains as fallback so a Haiku outage never blocks scans.

FALLBACK CHAIN:
  LLM result non-empty  →  use LLM result
  LLM fails / empty     →  fall back to regex pipeline (normalization.py)
"""

from __future__ import annotations

import json
import logging
from typing import Optional

logger = logging.getLogger(__name__)

# Accepted unit strings from LLM (lower-cased). Mapped to canonical units.
_LLM_UNIT_MAP: dict[str, str] = {
    "mg": "mg",
    "mcg": "mcg",
    "ug": "mcg",
    "µg": "mcg",
    "μg": "mcg",
    "g": "g",
    "iu": "IU",
    "밀리그램": "mg",
    "마이크로그램": "mcg",
    "그램": "g",
}

_SYSTEM_PROMPT = """\
You are an OCR post-processor for supplement and medicine labels.
Your only job: extract ingredients from noisy OCR text and return structured JSON.

Rules:
- Fix OCR noise: remove stray dots/punctuation from names and quantities.
  e.g.  "니푸록사지드(KP)." → name "니푸록사지드(KP)", ".200mg" → quantity 200 unit "mg"
- Merge split lines: if a name is on one line and the quantity on the next, combine them.
- Strip parenthetical English names from Korean ingredients.
  e.g.  "아연 (Zinc Gluconate) 10 mg" → name "아연", quantity 10, unit "mg"
  (Keep the original name language — do not translate.)
- Skip header lines: "영양성분", "Supplement Facts", "Serving Size", "원재료명", etc.
- Skip lines with no quantity+unit.
- Normalize units: "밀리그램" → "mg", "마이크로그램" → "mcg", "그램" → "g".
- Quantities with comma thousands-separators: "1,000" → 1000 (not 1.0).

Return ONLY a JSON array, no explanation, no markdown fences.
Each item: {"name": "<ingredient name>", "quantity": <number>, "unit": "<mg|mcg|g|IU>"}
If no ingredients found, return [].
"""


async def extract_ingredients_llm(raw_text: str) -> Optional[list[dict]]:
    """
    Call Claude Haiku to extract structured ingredients from raw OCR text.

    Returns:
        List of dicts with keys: name (str), quantity (float), unit (str).
        Returns None if the API key is not configured or the call fails —
        callers should fall back to the regex pipeline.
    """
    from app.config import settings

    if not settings.anthropic_api_key:
        logger.debug("ANTHROPIC_API_KEY not set — skipping LLM normalizer")
        return None

    try:
        import anthropic
    except ImportError:
        logger.warning("anthropic package not installed — skipping LLM normalizer")
        return None

    client = anthropic.Anthropic(api_key=settings.anthropic_api_key)

    try:
        message = client.messages.create(
            model="claude-haiku-4-5-20251001",
            max_tokens=512,
            temperature=0,
            system=_SYSTEM_PROMPT,
            messages=[
                {
                    "role": "user",
                    "content": f"Label OCR text:\n\n{raw_text}",
                }
            ],
        )
    except Exception as exc:
        logger.warning("LLM normalizer API call failed: %s — falling back to regex", exc)
        return None

    raw_response = message.content[0].text.strip() if message.content else ""

    if not raw_response:
        logger.warning("LLM normalizer returned empty response")
        return None

    # Strip markdown code fences if model adds them despite instructions
    if raw_response.startswith("```"):
        lines = raw_response.splitlines()
        raw_response = "\n".join(
            line for line in lines if not line.startswith("```")
        ).strip()

    try:
        parsed = json.loads(raw_response)
    except json.JSONDecodeError as exc:
        logger.warning("LLM normalizer returned invalid JSON: %s — raw: %.200s", exc, raw_response)
        return None

    if not isinstance(parsed, list):
        logger.warning("LLM normalizer returned non-list JSON — falling back")
        return None

    return _validate_and_clean(parsed)


def _validate_and_clean(items: list) -> list[dict]:
    """
    Validate and clean each item returned by the LLM.
    Silently drops malformed items rather than failing the whole batch.
    """
    cleaned = []
    for item in items:
        if not isinstance(item, dict):
            continue

        name = str(item.get("name", "")).strip()
        if not name:
            continue

        try:
            quantity = float(item.get("quantity", 0))
        except (TypeError, ValueError):
            continue

        if quantity <= 0:
            continue

        raw_unit = str(item.get("unit", "")).strip().lower()
        unit = _LLM_UNIT_MAP.get(raw_unit)
        if unit is None:
            logger.debug("LLM normalizer: unknown unit %r for %r — skipping", raw_unit, name)
            continue

        cleaned.append({"name": name, "quantity": quantity, "unit": unit})

    return cleaned
