"""
Consent + profile-audit service.

Wraps the append-only public.user_consents and public.profile_audit_log
tables (migration 20260512000100). Both tables are APPEND-ONLY — this
module exposes only INSERT + SELECT, never UPDATE / DELETE.

Why a service layer instead of inline route code: the consent record gets
augmented with server-side ip + user-agent BEFORE insert, and the audit
list does shape normalisation (timestamp ISO string, jsonb pass-through).
Keeping the route layer thin makes the test seam clean.
"""

from __future__ import annotations

import logging
from typing import Any

from supabase import Client

logger = logging.getLogger(__name__)


def record_consent(
    *,
    user_id: str,
    scope: str,
    version: str,
    action: str,
    ip_address: str | None,
    user_agent: str | None,
    supabase: Client,
) -> dict[str, Any]:
    """
    Append a row to public.user_consents.

    The caller (route layer) is responsible for pulling ip_address +
    user_agent from the request. We never trust the client body for those.

    Returns the inserted row (Supabase select=representation). Raises on
    insert failure — the route maps to a 500.
    """
    logger.info(
        "consent record: user=%s scope=%s version=%s action=%s",
        user_id, scope, version, action,
    )
    payload = {
        "user_id": user_id,
        "scope": scope,
        "version": version,
        "action": action,
        "ip_address": ip_address,
        "user_agent": user_agent,
    }
    resp = supabase.table("user_consents").insert(payload).execute()
    data = resp.data or []
    if not data:
        raise RuntimeError("consent insert returned no row")
    return data[0]


def list_consents(*, user_id: str, supabase: Client) -> list[dict[str, Any]]:
    """
    Fetch every consent event for the user, newest-first.

    Callers can compute the current state of any (scope, version) by taking
    the first matching row in this list — we deliberately return the full
    history so the user sees their own audit trail.
    """
    resp = (
        supabase.table("user_consents")
        .select("*")
        .eq("user_id", user_id)
        .order("recorded_at", desc=True)
        .execute()
    )
    return list(resp.data or [])


def list_profile_audit(*, user_id: str, supabase: Client) -> list[dict[str, Any]]:
    """
    Fetch every audit row written by the profiles UPDATE trigger.

    Newest-first. Bounded by the user-facing UI to a sane page; we don't
    paginate here yet because a single user is unlikely to have more than
    a few hundred audit rows across normal usage.
    """
    resp = (
        supabase.table("profile_audit_log")
        .select("*")
        .eq("user_id", user_id)
        .order("changed_at", desc=True)
        .execute()
    )
    return list(resp.data or [])
