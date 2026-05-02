"""
Supabase service_role client — backend-api exclusive.

This client uses the service_role key, which bypasses RLS.
It must NEVER be exposed to the mobile app or any frontend.

All writes that modify ocr_sessions audit fields, supplement_logs,
nutrient_entries, analysis_runs, and analysis_results go through
this client — not the anon client.

Usage:
    from app.core.supabase import get_supabase
    supabase = get_supabase()

The client is a module-level singleton initialized on first call.
"""

from __future__ import annotations

import logging

from supabase import Client, create_client

from app.config import settings

logger = logging.getLogger(__name__)

_supabase_client: Client | None = None


def get_supabase() -> Client:
    """Return the singleton Supabase service_role client."""
    global _supabase_client
    if _supabase_client is None:
        logger.info("Initializing Supabase service_role client for %s", settings.supabase_url)
        _supabase_client = create_client(
            settings.supabase_url,
            settings.supabase_service_role_key,
        )
    return _supabase_client


def create_supabase_service_client(url: str, service_role_key: str) -> Client:
    """Build a fresh service_role client against an explicit URL/key.

    Integration tests use this to point at a separate test project without
    leaking the singleton's configuration into prod-shaped requests.
    """
    return create_client(url, service_role_key)
