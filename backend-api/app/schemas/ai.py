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
    # Post-pivot extension fields (additive, optional). Not all callers send these yet.
    soreness: bool = False
    low_appetite: bool = False
    custom_note: str | None = Field(None, max_length=200)


class CitedEvidenceCard(BaseModel):
    """Trace of which Evidence Library card was cited in this AI response."""

    card_id: str
    card_version: int
    topic: str
    evidence_level: str


class AIExplainRequest(BaseModel):
    # Either analysis_run_id (legacy stack-only path) or recovery_summary_id
    # (post-pivot path) is allowed. Both may be set; service merges contexts.
    analysis_run_id: str | None = Field(
        None,
        description="Must belong to the authenticated user and be completed. Optional after 2026-05-04 pivot.",
    )
    recovery_summary_id: str | None = Field(
        None,
        description="Optional recovery analyzer output to ground today's-read explanation in.",
    )
    recent_state: RecentStateInput | None = None
    user_question: str | None = Field(None, max_length=500)


class AIResponseBody(BaseModel):
    summary: str
    caution_notes: list[str]
    suggested_actions: list[str]
    disclaimer: str
    model_version: str
    cited_evidence_card_ids: list[CitedEvidenceCard] = Field(default_factory=list)


class AIExplainResponse(BaseModel):
    explanation_id: str
    # Either analysis_run_id or recovery_summary_id (or both) — at least one.
    analysis_run_id: str | None = None
    recovery_summary_id: str | None = None
    response: AIResponseBody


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
