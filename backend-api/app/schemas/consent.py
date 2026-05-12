"""
Consent + profile audit schemas.

Mirrors the controlled vocabularies and event-log shape of
supabase/migrations/20260512000100_user_consents_and_profile_audit.sql.
Both tables are APPEND-ONLY — the API never offers UPDATE / DELETE.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

# Keep in lockstep with the CHECK constraint in the migration.
ConsentScope = Literal[
    "terms_of_service",
    "privacy_policy",
    "health_data_processing",
    "wearable_sync",
    "ai_explanation",
    "marketing_email",
]
ConsentAction = Literal["accepted", "withdrawn"]


class ConsentRecordRequest(BaseModel):
    """
    POST /v1/account/consents — one event in the consent log.

    Withdrawal is a separate POST with action='withdrawn'; we never UPDATE
    an existing row. The backend captures the request's ip + user-agent
    server-side — never trust the client to set them.
    """

    scope: ConsentScope = Field(description="What the user is agreeing to.")
    version: str = Field(
        min_length=1,
        max_length=64,
        description=(
            "Version string the front-end shows alongside the consent text. "
            "e.g. 'tos-v3', 'privacy-2026-05', 'health-v1'."
        ),
    )
    action: ConsentAction = Field(
        default="accepted",
        description="'accepted' on initial agreement, 'withdrawn' on revocation.",
    )


class ConsentRecord(BaseModel):
    """One row of public.user_consents."""

    id: str
    user_id: str
    scope: ConsentScope
    version: str
    action: ConsentAction
    recorded_at: datetime
    ip_address: str | None = None
    user_agent: str | None = None


class ConsentListResponse(BaseModel):
    """
    GET /v1/account/consents — full append-only history for the user.

    Sorted newest-first by recorded_at. Callers can compute "current state
    of scope X" by taking the first matching row per (scope, version).
    """

    records: list[ConsentRecord]


class ProfileAuditRecord(BaseModel):
    """One row of public.profile_audit_log."""

    id: str
    user_id: str
    field: str
    old_value: Any | None = None
    new_value: Any | None = None
    changed_at: datetime
    source: str


class ProfileAuditListResponse(BaseModel):
    """GET /v1/account/audit/profile — append-only diff log for the user."""

    records: list[ProfileAuditRecord]
