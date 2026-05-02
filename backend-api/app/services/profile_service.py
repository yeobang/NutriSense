"""
Profile service — GET /v1/profile, PUT /v1/profile.

Reads and updates public.profiles via the service_role Supabase client.
RLS is bypassed — user_id is always scoped to auth.uid() from the JWT.

Design decisions:
  - PUT is a partial merge: only keys present in the request body are updated.
  - life_stage is passed through to analysis context; threshold adjustments
    are deferred (see docs/product/engine-rules.md) but the value is stored.
  - updated_at is not in the original profiles schema — we return None if absent.
"""

from __future__ import annotations

import logging

from supabase import Client

from app.core.errors import internal_error, not_found
from app.schemas.profile import ProfileResponse, ProfileUpdateRequest

logger = logging.getLogger(__name__)


async def get_profile(user_id: str, supabase: Client) -> ProfileResponse:
    """
    Fetch the current profile row for user_id.

    Raises:
        404  NOT_FOUND   — no profile row exists (should not happen post-signup)
        500  INTERNAL    — DB error
    """
    # maybe_single() returns data=None when no row exists, instead of raising —
    # users without a profile row (fresh signup pre-onboarding) hit this path
    # and must get a clean 404, not a 500.
    try:
        resp = (
            supabase.table("profiles")
            .select(
                "id, life_stage, goals, timezone, preferred_language, "
                "pregnancy_status, conditions, medications, allergies, "
                "created_at, updated_at"
            )
            .eq("id", user_id)
            .maybe_single()
            .execute()
        )
    except Exception as exc:
        logger.error("get_profile DB error for user=%s: %s", user_id, exc)
        raise internal_error("Failed to fetch profile")

    if resp is None or not resp.data:
        raise not_found("Profile")

    row = resp.data
    return ProfileResponse(
        user_id=row["id"],
        life_stage=row.get("life_stage") or "adult",
        goals=row.get("goals") or [],
        timezone=row.get("timezone") or "UTC",
        preferred_language=row.get("preferred_language") or "en",
        pregnancy_status=row.get("pregnancy_status") or "not_applicable",
        conditions=row.get("conditions") or [],
        medications=row.get("medications") or [],
        allergies=row.get("allergies") or [],
        created_at=str(row["created_at"]),
        updated_at=str(row["updated_at"]) if row.get("updated_at") else None,
    )


async def update_profile(
    user_id: str,
    request: ProfileUpdateRequest,
    supabase: Client,
) -> ProfileResponse:
    """
    Partial-update the profile row.

    Only fields explicitly set in the request body are written to the DB.
    Omitting a field is a no-op for that column.

    Raises:
        404  NOT_FOUND   — no profile row exists
        500  INTERNAL    — DB error
    """
    # Build the update payload from only the fields the client provided.
    updates: dict = {}
    if request.life_stage is not None:
        updates["life_stage"] = request.life_stage
    if request.goals is not None:
        updates["goals"] = request.goals
    if request.timezone is not None:
        updates["timezone"] = request.timezone
    if request.preferred_language is not None:
        updates["preferred_language"] = request.preferred_language
    if request.pregnancy_status is not None:
        updates["pregnancy_status"] = request.pregnancy_status
    if request.conditions is not None:
        updates["conditions"] = request.conditions
    if request.medications is not None:
        updates["medications"] = request.medications
    if request.allergies is not None:
        updates["allergies"] = request.allergies

    if not updates:
        # Nothing to update — return current state without a DB write.
        return await get_profile(user_id, supabase)

    # supabase-py: .update().eq().execute() returns the updated row(s) by default.
    # Chaining .select() after .eq() is invalid (SyncFilterRequestBuilder has no
    # .select method) and used to raise AttributeError -> 500 Failed to update.
    try:
        resp = (
            supabase.table("profiles")
            .update(updates)
            .eq("id", user_id)
            .execute()
        )
    except Exception as exc:
        logger.error("update_profile DB error for user=%s: %s", user_id, exc)
        raise internal_error("Failed to update profile")

    if not resp.data:
        raise not_found("Profile")

    row = resp.data[0] if isinstance(resp.data, list) else resp.data
    return ProfileResponse(
        user_id=row["id"],
        life_stage=row.get("life_stage") or "adult",
        goals=row.get("goals") or [],
        timezone=row.get("timezone") or "UTC",
        preferred_language=row.get("preferred_language") or "en",
        pregnancy_status=row.get("pregnancy_status") or "not_applicable",
        conditions=row.get("conditions") or [],
        medications=row.get("medications") or [],
        allergies=row.get("allergies") or [],
        created_at=str(row["created_at"]),
        updated_at=str(row["updated_at"]) if row.get("updated_at") else None,
    )
