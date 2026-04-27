"""
OCR router — POST /ocr/normalize

Accepts a Supabase Storage signed image URL and an ocr_session_id.
Returns normalized ingredients with per-item and overall confidence.

The mobile app should:
  1. Upload the label image to Supabase Storage.
  2. POST here with the signed URL + ocr_session_id.
  3. Display the response in the review screen (edit / retake / confirm).
  4. On user confirmation, save to supplement_logs via Supabase directly.
"""

import logging

from fastapi import APIRouter, HTTPException, status

from app.models.ocr import (
    ConfidenceLevel,
    OCRNormalizeRequest,
    OCRNormalizeResponse,
)
from app.services.normalization import classify_confidence, run_normalization_pipeline
from app.services.vision import run_document_text_detection

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/ocr", tags=["ocr"])


@router.post(
    "/normalize",
    response_model=OCRNormalizeResponse,
    summary="Normalize a supplement label image via Google Cloud Vision",
)
async def normalize_label(body: OCRNormalizeRequest) -> OCRNormalizeResponse:
    """
    Full OCR + normalization pipeline:
    1. Fetch image from Supabase Storage (signed URL).
    2. Send to Google Cloud Vision document_text_detection.
    3. Run normalization pipeline (clean → structure → unit → catalog match).
    4. Return structured ingredients + confidence metadata.

    The caller (mobile app) must still present a review screen before saving.
    """
    logger.info("OCR normalize request: session=%s", body.ocr_session_id)

    try:
        raw_text, overall_confidence = await run_document_text_detection(body.image_url)
    except RuntimeError as exc:
        logger.error("Vision API failure for session %s: %s", body.ocr_session_id, exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"OCR provider error: {exc}",
        )
    except Exception as exc:
        logger.error("Unexpected error fetching/processing image: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Image processing failed. Please try again.",
        )

    ingredients = run_normalization_pipeline(raw_text, overall_confidence)
    confidence_level = classify_confidence(overall_confidence)

    any_needs_review = confidence_level == ConfidenceLevel.low or any(
        i.needs_review for i in ingredients
    )

    logger.info(
        "OCR session=%s overall_confidence=%.3f level=%s ingredients=%d needs_review=%s",
        body.ocr_session_id,
        overall_confidence,
        confidence_level,
        len(ingredients),
        any_needs_review,
    )

    return OCRNormalizeResponse(
        ocr_session_id=body.ocr_session_id,
        overall_confidence=round(overall_confidence, 3),
        confidence_level=confidence_level,
        ingredients=ingredients,
        raw_text=raw_text,
        needs_review=any_needs_review,
    )
