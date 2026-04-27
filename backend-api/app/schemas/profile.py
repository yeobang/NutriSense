"""
Profile schemas — GET /v1/profile and PUT /v1/profile.

life_stage and preferred_language controlled vocabularies must stay in sync with
supabase/migrations/20260413000300_profiles_life_stage_goals.sql.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


LifeStage = Literal["child", "teen", "adult", "pregnant", "postpartum", "senior"]
PreferredLanguage = Literal["en", "ko"]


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
    created_at: str
    updated_at: str | None = None


class ProfileUpdateRequest(BaseModel):
    """
    PUT /v1/profile — partial update.

    All fields are optional. Only provided fields are updated.
    Omitting a field leaves it unchanged.
    """

    life_stage: LifeStage | None = Field(
        None,
        description="Update life-stage context. Affects report framing on next analysis.",
    )
    goals: list[str] | None = Field(
        None,
        description="Replace the full goals array. Pass [] to clear.",
    )
    timezone: str | None = Field(
        None,
        description="IANA timezone string. Pass 'UTC' to reset.",
    )
    preferred_language: PreferredLanguage | None = Field(
        None,
        description="UI language preference: en | ko.",
    )
