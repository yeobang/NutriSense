"""
Profile schemas — GET /v1/profile and PUT /v1/profile.

life_stage and preferred_language controlled vocabularies must stay in sync with
supabase/migrations/20260413000300_profiles_life_stage_goals.sql.
"""

from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field


LifeStage = Literal["child", "teen", "adult", "pregnant", "postpartum", "senior"]
PreferredLanguage = Literal["en", "ko"]
Gender = Literal["male", "female", "other", "prefer_not_to_say"]


PregnancyStatus = Literal["not_applicable", "pregnant", "breastfeeding", "prefer_not_to_say"]


class ProfileResponse(BaseModel):
    """
    GET /v1/profile — current profile state.

    All fields reflect the current row in public.profiles.
    life_stage and goals drive analysis context and report framing.
    """

    user_id: str
    life_stage: LifeStage = Field(
        description=(
            "Life-stage context for analysis. "
            "Drives threshold adjustments in future rules versions. "
            "adult = general adult RDA values (rules/1.0.0.json default)."
        )
    )
    goals: list[str] = Field(
        description=(
            "User-selected health goals. Used for report framing, not threshold computation. "
            "Examples: bone_health, energy, immune_support."
        )
    )
    timezone: str = Field(
        description="IANA timezone string (e.g. Asia/Seoul). Used for timing display."
    )
    preferred_language: PreferredLanguage = Field(
        description="UI language preference. Included in consultation report exports."
    )
    date_of_birth: date | None = Field(
        None,
        description="Optional ISO date used to derive age bands for demographic-aware analysis.",
    )
    gender: Gender | None = Field(
        None,
        description="Optional user-reported gender/sex context for demographic-aware thresholds.",
    )
    pregnancy_status: PregnancyStatus = "not_applicable"
    conditions: list[str] = Field(default_factory=list)
    medications: list[str] = Field(default_factory=list)
    allergies: list[str] = Field(default_factory=list)
    created_at: str
    updated_at: str | None = None


class ProfileUpdateRequest(BaseModel):
    """
    PUT /v1/profile — partial update.

    All fields are optional. Only provided fields are updated.
    Omitting a field leaves it unchanged.
    """

    life_stage: LifeStage | None = Field(None)
    goals: list[str] | None = Field(None, description="Replace the full goals array. Pass [] to clear.")
    timezone: str | None = Field(None)
    preferred_language: PreferredLanguage | None = Field(None)
    date_of_birth: date | None = Field(
        None,
        description="ISO date (YYYY-MM-DD). Pass null to clear.",
    )
    gender: Gender | None = Field(None, description="Pass null to clear.")
    pregnancy_status: PregnancyStatus | None = Field(None)
    conditions: list[str] | None = Field(None, description="Replace the full conditions array. Pass [] to clear.")
    medications: list[str] | None = Field(None, description="Replace the full medications array. Pass [] to clear.")
    allergies: list[str] | None = Field(None, description="Replace the full allergies array. Pass [] to clear.")
