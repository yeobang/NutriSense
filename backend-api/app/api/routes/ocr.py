"""
POST /v1/ocr/normalize

Route handler — thin layer only. All business logic lives in
app/services/ocr_service.normalize_ocr_session.

Conflict rule enforced by the service:
  If the session already has raw_text or normalized_result populated,
  the service raises 409 SESSION_ALREADY_REVIEWED. The route propagates
  it directly to the mobile client.
"""

import logging

from fastapi import APIRouter, HTTPException, status

from app.core.auth import CurrentUserId
from app.core.errors import bad_gateway, internal_error
from app.core.supabase import get_supabase
from app.schemas.ocr import OCRNormalizeRequest, OCRNormalizeResponse
from app.services.ocr_service import normalize_ocr_session

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/ocr", tags=["ocr"])


@router.post(
    "/normalize",
    response_model=OCRNormalizeResponse,
    status_code=status.HTTP_200_OK,
    summary="Normalize a supplement label image via Google Cloud Vision",
    responses={
        401: {"description": "Missing or invalid JWT"},
        403: {"description": "OCR session belongs to another user"},
        404: {"description": "ocr_session_id not found"},
        409: {"description": "Session already processed — start a new session to re-scan"},
        502: {"description": "Google Cloud Vision API failure"},
    },
)
async def normalize_label(
    body: OCRNormalizeRequest,
    user_id: CurrentUserId,
) -> OCRNormalizeResponse:
    """
    Full OCR + normalization pipeline.

    The mobile app must:
      1. Upload the label image to Supabase Storage (supplement-labels bucket)
      2. Create an ocr_sessions row (status='pending')
      3. POST here with the signed URL + ocr_session_id
      4. Present the result on a review screen (edit / retake / confirm)
      5. On confirmation, call POST /v1/supplements/log

    Conflict guard: if raw_text or normalized_result is already set on the
    session, returns 409. The mobile app should not retry — create a new session.
    """
    logger.info("OCR normalize: session=%s user=%s", body.ocr_session_id, user_id)

    # Language selection: explicit body field wins; otherwise read profile.preferred_language;
    # default to "en". Failures fetching profile are non-fatal — we just stay on default.
    lang = body.lang
    if not lang:
        try:
            profile_resp = (
                get_supabase()
                .table("profiles")
                .select("preferred_language")
                .eq("id", user_id)
                .maybe_single()
                .execute()
            )
            if profile_resp and profile_resp.data:
                lang = profile_resp.data.get("preferred_language") or "en"
        except Exception:
            lang = "en"
    lang = lang or "en"

    try:
        return await normalize_ocr_session(
            session_id=body.ocr_session_id,
            image_url=body.image_url,
            user_id=user_id,
            supabase=get_supabase(),
            lang=lang,
        )
    except HTTPException:
        raise  # structured errors from service layer — propagate as-is
    except RuntimeError as exc:
        # Vision API errors not caught in service (edge case)
        raise bad_gateway("OCR_PROVIDER_ERROR", str(exc))
    except Exception as exc:
        logger.error("Unexpected OCR error: %s", exc, exc_info=True)
        raise internal_error("Image processing failed. Please try again.")
