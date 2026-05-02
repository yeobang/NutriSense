"""
OCR session service — normalize_ocr_session.

Service boundary:
  This module is the EXCLUSIVE writer of the following ocr_sessions columns:
    - raw_text
    - normalized_result
    - overall_confidence

  These are immutable audit fields per docs/product/domain-model.md.
  Enforcement is also in the DB trigger (prevent_immutable_update —
  migration 20260411000003), but this service enforces it first in application code.

Conflict rule (per api-contracts.md):
  If raw_text or normalized_result is already populated, the session has already
  been normalized. Return 409 SESSION_ALREADY_REVIEWED — do NOT re-process.
  Callers should start a new ocr_session to re-scan a label.
"""

import logging

from supabase import Client

from app.core.errors import bad_gateway, conflict, forbidden, internal_error, not_found
from app.models.ocr import NormalizedIngredient
from app.schemas.ocr import OCRNormalizeResponse
from app.services.gemini_extractor import extract_with_gemini
from app.services.normalization import (
    classify_confidence,
    match_catalog,
    run_normalization_pipeline,
)
from app.services.product_classifier import classify_product
from app.services.vision import fetch_image_bytes, run_document_text_detection

logger = logging.getLogger(__name__)


def _catalog_fields(name: str, lang: str = "en") -> dict:
    """Run catalog fuzzy-match and return canonical name + needs_review.

    Returned `name` is the catalog canonical name *localized to `lang`* when
    matched (so the UI surfaces "비타민 C" for Korean users, "Vitamin C" for
    English, etc.); when nothing matches we fall back to the raw OCR text
    so the user still sees what was detected and can correct it.
    """
    catalog_id, match_confidence, canonical_name = match_catalog(name, lang=lang)
    from app.config import settings
    needs_review = match_confidence < settings.ocr_low_confidence_threshold
    return {
        "catalog_id": catalog_id,
        "name": canonical_name or name,
        "match_confidence": round(match_confidence, 3),
        "needs_review": needs_review,
    }


async def normalize_ocr_session(
    *,
    session_id: str,
    image_url: str,
    user_id: str,
    supabase: Client,
    lang: str = "en",
) -> OCRNormalizeResponse:
    """
    Full OCR normalize workflow for one ocr_session row.

    Args:
        session_id: ocr_sessions.id from the mobile request
        image_url:  signed Supabase Storage URL for the label image
        user_id:    authenticated user's UUID (from JWT sub claim)
        supabase:   service_role client — needed to write audit fields

    Returns:
        OCRNormalizeResponse with ingredients + confidence metadata

    Raises:
        404  SESSION_NOT_FOUND        — session row does not exist
        403  FORBIDDEN                — session belongs to another user
        409  SESSION_ALREADY_REVIEWED — raw_text or normalized_result already set
        502  OCR_PROVIDER_ERROR       — Google Cloud Vision API failure
        500  INTERNAL_ERROR           — unexpected DB or pipeline failure
    """
    # ------------------------------------------------------------------
    # Step 1: Fetch session — verify existence and ownership.
    # ------------------------------------------------------------------
    result = (
        supabase.table("ocr_sessions")
        .select("id, user_id, status, raw_text, normalized_result")
        .eq("id", session_id)
        .maybe_single()
        .execute()
    )

    session = result.data
    if session is None:
        raise not_found("OCR session")

    if session["user_id"] != user_id:
        # Return 403, not 404, to avoid leaking session existence to wrong users.
        raise forbidden()

    # ------------------------------------------------------------------
    # Step 2: Conflict check — do not re-normalize an already-processed session.
    #
    # Two conditions independently trigger 409:
    #   a) raw_text or normalized_result already set — Vision API already ran.
    #   b) status is a terminal state ('reviewed' or 'failed') — session lifecycle
    #      is over regardless of whether audit fields were written (e.g. partial
    #      failure left status='failed' with raw_text=None).
    #
    # Re-processing would:
    #   - waste a Vision API call (free-tier quota)
    #   - violate the immutability contract (trigger blocks the write anyway)
    #   - risk non-deterministic results on retries
    # ------------------------------------------------------------------
    _TERMINAL_STATUSES = {"reviewed", "failed"}
    already_processed = (
        session.get("raw_text") is not None
        or session.get("normalized_result") is not None
        or session.get("status") in _TERMINAL_STATUSES
    )
    if already_processed:
        logger.warning(
            "OCR session %s already processed — rejecting re-normalize. "
            "status=%s user=%s",
            session_id,
            session.get("status"),
            user_id,
        )
        raise conflict(
            "SESSION_ALREADY_REVIEWED",
            "This OCR session has already been processed. "
            "Create a new ocr_session row to re-scan a label.",
        )

    # ------------------------------------------------------------------
    # Step 3+4: Extract and normalize.
    #
    # Primary path — Gemini 2.0 Flash (VLM):
    #   Sees the image directly. Handles any angle, lighting, language,
    #   table layout. Returns raw_text + structured ingredients in one call.
    #   Requires GEMINI_API_KEY in .env (free: 1,500 req/day).
    #
    # Fallback — Google Cloud Vision + regex pipeline:
    #   Pure OCR → normalization.py regex heuristics.
    #   Used when GEMINI_API_KEY is not set or Gemini call fails.
    # ------------------------------------------------------------------
    gemini_result = await extract_with_gemini(image_url)

    if gemini_result is not None:
        raw_text, gemini_ingredients = gemini_result
        overall_confidence = 0.95  # Gemini handles image quality internally
        confidence_level = classify_confidence(overall_confidence)
        logger.info(
            "OCR session=%s: Gemini extracted %d ingredients",
            session_id, len(gemini_ingredients),
        )
        # _catalog_fields returns `name` (canonical from catalog when matched,
        # raw OCR text otherwise) so we must NOT also pass name= explicitly —
        # that raises TypeError: got multiple values for keyword argument.
        ingredients = [
            NormalizedIngredient(
                original_text=item["name"],
                quantity=item["quantity"],
                unit=item["unit"],
                **_catalog_fields(item["name"], lang=lang),
            )
            for item in gemini_ingredients
        ]
    else:
        # Fallback: Google Cloud Vision + regex
        logger.info("OCR session=%s: using Vision API + regex fallback", session_id)
        try:
            raw_text, overall_confidence = await run_document_text_detection(image_url)
        except RuntimeError as exc:
            raise bad_gateway("OCR_PROVIDER_ERROR", str(exc))
        confidence_level = classify_confidence(overall_confidence)
        ingredients = run_normalization_pipeline(raw_text, overall_confidence)

    any_needs_review = confidence_level.value == "low" or any(
        i.needs_review for i in ingredients
    )

    # ------------------------------------------------------------------
    # Step 5: Write immutable audit fields to ocr_sessions.
    #
    # This UPDATE uses service_role (bypasses RLS).
    # The DB trigger (prevent_immutable_update) will block any subsequent
    # attempt to overwrite these fields — even from service_role.
    #
    # normalized_result stores the full pipeline output as JSONB for audit.
    # The response body is derived from this same data.
    #
    # TODO: Wrap in retry logic (exponential backoff, max 3 attempts) for
    # transient Supabase connectivity errors before production deploy.
    # ------------------------------------------------------------------
    normalized_payload: dict = {
        "overall_confidence": round(overall_confidence, 3),
        "confidence_level": confidence_level.value,
        "needs_review": any_needs_review,
        "ingredients": [i.model_dump() for i in ingredients],
    }

    update_result = (
        supabase.table("ocr_sessions")
        .update(
            {
                "raw_text": raw_text,
                "normalized_result": normalized_payload,
                "overall_confidence": round(overall_confidence, 3),
            }
        )
        .eq("id", session_id)
        .execute()
    )

    if not update_result.data:
        # Supabase returns [] data if no rows were updated (e.g. row deleted
        # between the fetch and the update — race condition).
        logger.error(
            "OCR session %s: audit write returned no rows — possible race condition",
            session_id,
        )
        raise internal_error("Failed to persist OCR results. Please try again.")

    # ------------------------------------------------------------------
    # Step 6: Classify product type from raw OCR text.
    #
    # This runs AFTER normalization so the full raw_text is available.
    # The result is attached to the response so the mobile app can gate
    # the supplement-log flow on product_type == "supplement".
    # Only the classification metadata is returned here; the analysis
    # gate lives in analysis_service.create_analysis_run.
    # ------------------------------------------------------------------
    classification = classify_product(raw_text)

    logger.info(
        "OCR session=%s user=%s confidence=%.3f level=%s ingredients=%d "
        "needs_review=%s product_type=%s product_confidence=%.2f",
        session_id,
        user_id,
        overall_confidence,
        confidence_level.value,
        len(ingredients),
        any_needs_review,
        classification.product_type.value,
        classification.confidence,
    )

    return OCRNormalizeResponse(
        ocr_session_id=session_id,
        overall_confidence=round(overall_confidence, 3),
        confidence_level=confidence_level,
        ingredients=ingredients,
        raw_text=raw_text,
        needs_review=any_needs_review,
        product_type=classification.product_type,
        product_type_confidence=round(classification.confidence, 2),
        classification_source=classification.classification_source,
    )
