"""
Google Cloud Vision API wrapper.

Responsibilities:
- Accept an image URL (Supabase Storage signed URL).
- Fetch the image bytes.
- Call Vision API document_text_detection.
- Return raw text and overall_confidence (mean symbol confidence).

Does NOT perform any normalization or parsing — that is normalization.py's job.
"""

import httpx
from google.cloud import vision
from google.oauth2 import service_account

from app.config import settings


def _build_vision_client() -> vision.ImageAnnotatorClient:
    """
    Build the Vision client.

    Prefers an explicit service-account JSON path from settings (loaded from
    .env via pydantic-settings, which does NOT propagate to os.environ).
    Falls back to Application Default Credentials when the path is empty.
    """
    cred_path = settings.google_application_credentials
    if cred_path:
        creds = service_account.Credentials.from_service_account_file(cred_path)
        return vision.ImageAnnotatorClient(credentials=creds)
    return vision.ImageAnnotatorClient()


async def fetch_image_bytes(url: str) -> bytes:
    """Download image from a signed Supabase Storage URL."""
    async with httpx.AsyncClient(timeout=15) as client:
        response = await client.get(url)
        response.raise_for_status()
        return response.content


def _mean_symbol_confidence(annotation: vision.TextAnnotation) -> float:
    """
    Compute mean confidence from all symbols in the fullTextAnnotation.
    Falls back to 0.0 if no symbols are present.
    """
    confidences: list[float] = []
    for page in annotation.pages:
        for block in page.blocks:
            for paragraph in block.paragraphs:
                for word in paragraph.words:
                    for symbol in word.symbols:
                        confidences.append(symbol.confidence)
    if not confidences:
        return 0.0
    return sum(confidences) / len(confidences)


async def run_document_text_detection(image_url: str) -> tuple[str, float]:
    """
    Call Google Cloud Vision document_text_detection.

    Returns:
        (raw_text, overall_confidence)
        raw_text: full extracted text string
        overall_confidence: mean symbol confidence across the document (0.0–1.0)
    """
    image_bytes = await fetch_image_bytes(image_url)

    client = _build_vision_client()
    image = vision.Image(content=image_bytes)
    response = client.document_text_detection(image=image)

    if response.error.message:
        raise RuntimeError(
            f"Vision API error [{response.error.code}]: {response.error.message}"
        )

    full_text = response.full_text_annotation.text or ""
    overall_confidence = _mean_symbol_confidence(response.full_text_annotation)

    return full_text, overall_confidence
