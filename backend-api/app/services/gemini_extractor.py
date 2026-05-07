"""
Gemini Vision extractor — replaces Google Cloud Vision + LLM normalizer.

Calls Gemini 2.5 Flash with the label image directly. The model:
  - reads the image (handles any angle, lighting, multi-language)
  - extracts raw text for the audit trail
  - returns structured ingredient JSON in one shot

No intermediate OCR noise, no regex fragility. Falls back to
Google Cloud Vision + regex pipeline if GEMINI_API_KEY is not set.

Quota note: Google AI Studio free tier for `gemini-2.5-flash` is currently
~20 requests/day per project (verified 2026-05-02 via 429 RESOURCE_EXHAUSTED
error code with quotaValue: '20'). Sufficient for solo dev testing only.
Beta and production deployments need a paid-tier key (Pay-as-you-go) — get
one at https://aistudio.google.com/apikey or via GCP billing.
"""

from __future__ import annotations

import json
import logging
from typing import Optional

import httpx

logger = logging.getLogger(__name__)

_PROMPT = """\
이 이미지는 영양보충제 또는 의약품 라벨입니다. 라벨에서 정보를 추출하세요.

아래 JSON 형식으로만 응답하세요 (마크다운 코드 블록 없이, 설명 없이):
{
  "raw_text": "<라벨에서 읽을 수 있는 모든 텍스트, 줄바꿈 포함>",
  "ingredients": [
    {"name": "<원래 언어 그대로의 성분명>", "quantity": <숫자>, "unit": "<mg|mcg|g|IU>"}
  ]
}

추출 규칙:
- 성분명은 원래 언어를 유지하세요 (한국어/일본어/중국어/영어).
- OCR 노이즈를 수정하세요: ".200mg" → 200 mg, "1,000 mg" → 1000, "니푸록사지드(KP)." → "니푸록사지드(KP)"
- 건너뛸 항목: 헤더(영양성분, Supplement Facts, Serving Size, 원재료명), 브랜드명, 퍼센트(%) 값
- 수량과 단위가 명확하지 않은 항목은 건너뛰세요.
- 성분이 없으면 "ingredients": [] 로 반환하세요.
- unit은 반드시 mg / mcg / g / IU 중 하나로 통일하세요.
  (밀리그램→mg, 마이크로그램→mcg, 그램→g, 국제단위→IU)

알려진 성분 힌트(라벨에서 보이면 이 표기 그대로 또는 가장 가까운 명칭으로 추출):
- Vitamins: Vitamin A, Vitamin B1, Vitamin B2, Vitamin B3 (Niacin), Vitamin B6,
  Vitamin B12, Vitamin C, Vitamin D, Vitamin D3, Vitamin E, Vitamin K2,
  Folate, Biotin
- Minerals: Calcium, Iron, Magnesium, Zinc, Iodine, Potassium, Selenium,
  Copper, Manganese, Chromium, Molybdenum, Boron
- Omega/Fats: Omega-3, EPA, DHA, Alpha-Linolenic Acid, Linoleic Acid
- Amino acids: L-Carnitine, L-Tryptophan, L-Cysteine, N-Acetyl L-Cysteine,
  L-Ornithine, L-Theanine
- Probiotics / Herbs: Probiotics, Lactobacillus, Bifidobacterium, Inulin,
  Curcumin (Turmeric), Ginkgo biloba, Resveratrol, Bioperine, Eleutherococcus
  senticosus, Stevia
- Antioxidants/other: Coenzyme Q10 (CoQ10), Alpha Lipoic Acid, Lutein,
  Lycopene, Glucosamine, Chondroitin Sulfate, Melatonin, Rutin, PABA

Excipient/필러는 추출 대상이 아닙니다 (건너뛰세요): Microcrystalline Cellulose,
Silica, Gelatin, Glycerin, Hydroxypropyl Methylcellulose, Magnesium Stearate,
Soy Lecithin, Sunflower Lecithin, Maltodextrin, Rice Flour, Stearic Acid,
Natural/Artificial Flavor, Coloring agents, Talc, Carrageenan, Xanthan Gum.
영양성분 표시(Total Fat, Cholesterol, Calories, Trans Fat, Saturated Fat 등)도
보충제가 아니므로 건너뛰세요.
"""

_ACCEPTED_UNITS = {"mg", "mcg", "g", "IU"}


async def extract_with_gemini(
    image_url: str,
) -> Optional[tuple[str, list[dict]]]:
    """
    Call Gemini 2.0 Flash with the label image.

    Returns:
        (raw_text, ingredients) on success
        None if GEMINI_API_KEY is not configured or the call fails
    """
    from app.config import settings

    if not settings.gemini_api_key:
        logger.debug("GEMINI_API_KEY not set — skipping Gemini extractor")
        return None

    try:
        from google import genai
        from google.genai import types
    except ImportError:
        logger.warning("google-genai not installed — skipping Gemini extractor")
        return None

    # Download image bytes (Supabase signed URL → bytes)
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.get(image_url)
            resp.raise_for_status()
            image_bytes = resp.content
            mime_type = resp.headers.get("content-type", "image/jpeg").split(";")[0].strip()
    except Exception as exc:
        logger.warning("Gemini extractor: image download failed: %s", exc)
        return None

    client = genai.Client(api_key=settings.gemini_api_key)

    try:
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=[
                types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
                types.Part.from_text(text=_PROMPT),
            ],
            config=types.GenerateContentConfig(
                temperature=0,
                # gemini-2.5-flash uses internal thinking tokens (~1k–1.5k) that
                # count against this limit; 1024 leaves <50 tokens for the actual
                # JSON output, truncating raw_text mid-string and breaking parsing.
                max_output_tokens=4096,
                response_mime_type="application/json",
            ),
        )
    except Exception as exc:
        logger.warning("Gemini extractor: API call failed: %s — will use fallback", exc)
        return None

    raw_response = response.text.strip() if response.text else ""
    if not raw_response:
        logger.warning("Gemini extractor: empty response")
        return None

    # Strip markdown fences just in case
    if raw_response.startswith("```"):
        lines = raw_response.splitlines()
        raw_response = "\n".join(l for l in lines if not l.startswith("```")).strip()

    try:
        data = json.loads(raw_response)
    except json.JSONDecodeError as exc:
        logger.warning("Gemini extractor: invalid JSON: %s — raw: %.300s", exc, raw_response)
        return None

    raw_text = str(data.get("raw_text", "")).strip()
    ingredients = _validate_ingredients(data.get("ingredients", []))

    logger.info(
        "Gemini extractor: extracted %d ingredients (raw_text_len=%d)",
        len(ingredients),
        len(raw_text),
    )
    return raw_text, ingredients


def _validate_ingredients(items: list) -> list[dict]:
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
        unit = str(item.get("unit", "")).strip()
        if unit not in _ACCEPTED_UNITS:
            logger.debug("Gemini extractor: unknown unit %r for %r — skipping", unit, name)
            continue
        cleaned.append({"name": name, "quantity": quantity, "unit": unit})
    return cleaned
