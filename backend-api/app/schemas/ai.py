"""
AI assistant schemas — POST /v1/ai/explain.
See docs/product/api-contracts.md for the full contract.
"""

from __future__ import annotations

from pydantic import BaseModel, Field


class RecentStateInput(BaseModel):
    fatigue: bool = False
    poor_sleep: bool = False
    stress: bool = False
    stomach_discomfort: bool = False
    custom_note: str | None = Field(None, max_length=200)


class AIExplainRequest(BaseModel):
    analysis_run_id: str = Field(..., description="Must belong to the authenticated user and be completed")
    recent_state: RecentStateInput | None = None
    user_question: str | None = Field(None, max_length=500)


class AIExplainResponse(BaseModel):
    explanation_id: str
    analysis_run_id: str
    response: AIResponseBody


class AIResponseBody(BaseModel):
    summary: str
    caution_notes: list[str]
    suggested_actions: list[str]
    disclaimer: str
    model_version: str


# ---------------------------------------------------------------------------
# Pre-save / preview variant — used from result-summary screen before the
# user has committed the candidate to their stack. No analysis_run_id yet.
# ---------------------------------------------------------------------------


class CandidateIngredientInput(BaseModel):
    name: str
    quantity: float | None = None
    unit: str | None = None


class AIExplainPreviewRequest(BaseModel):
    product_name: str | None = Field(None, max_length=120)
    candidate_ingredients: list[CandidateIngredientInput]
    recent_state: RecentStateInput | None = None
    user_question: str | None = Field(None, max_length=500)


class AIExplainPreviewResponse(BaseModel):
    response: AIResponseBody
