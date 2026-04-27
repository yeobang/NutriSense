"""
OCR schemas — re-exports from app.models.ocr for backward compatibility.

app/models/ocr.py is the canonical source (tests reference it directly).
New code should import from app.schemas.ocr so we have one migration path
when models/ is eventually retired.
"""

from app.models.ocr import (  # noqa: F401
    ConfidenceLevel,
    NormalizedIngredient,
    OCRNormalizeRequest,
    OCRNormalizeResponse,
)

__all__ = [
    "ConfidenceLevel",
    "NormalizedIngredient",
    "OCRNormalizeRequest",
    "OCRNormalizeResponse",
]
