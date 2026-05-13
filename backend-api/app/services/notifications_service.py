"""
Notification preferences + device registry service (B019).

Wraps Supabase calls for:
  - per-user notification preferences (one row per user, lazy-created)
  - per-device Expo push token registry (multi-row per user)
  - send_to_user(): fan out a payload to every registered token via Expo's
    push API. Used by the (future) scheduler — no /v1 route exposes this.

Lazy creation: GET /v1/notifications/preferences returns the all-defaults
row when nothing exists yet. PUT performs an UPSERT so first-touch and
subsequent-touch are the same code path.
"""

from __future__ import annotations

import json
import logging
import urllib.error
import urllib.request
from datetime import time as time_t
from typing import Any

from supabase import Client

from app.schemas.notifications import (
    DeviceRecord,
    NotificationPreferences,
    NotificationPreferencesUpdate,
)

logger = logging.getLogger(__name__)

EXPO_PUSH_API = "https://exp.host/--/api/v2/push/send"

# Default values mirror the migration's column DEFAULTs. Used when no row
# exists yet and a GET should return defaults rather than 404.
_DEFAULTS: dict[str, Any] = {
    "daily_intake_reminder": True,
    "weekly_insights": True,
    "caution_alert": False,
    "sync_status": False,
    "streak": False,
    "quiet_hours_start": None,
    "quiet_hours_end": None,
    "quiet_hours_timezone": "Asia/Seoul",
}


def _row_to_prefs(row: dict[str, Any]) -> NotificationPreferences:
    """Coerce a Supabase row dict into the response model."""
    qhs = row.get("quiet_hours_start")
    qhe = row.get("quiet_hours_end")
    return NotificationPreferences(
        daily_intake_reminder=row.get("daily_intake_reminder", True),
        weekly_insights=row.get("weekly_insights", True),
        caution_alert=row.get("caution_alert", False),
        sync_status=row.get("sync_status", False),
        streak=row.get("streak", False),
        quiet_hours_start=time_t.fromisoformat(qhs) if isinstance(qhs, str) else qhs,
        quiet_hours_end=time_t.fromisoformat(qhe) if isinstance(qhe, str) else qhe,
        quiet_hours_timezone=row.get("quiet_hours_timezone", "Asia/Seoul"),
    )


def get_preferences(*, user_id: str, supabase: Client) -> NotificationPreferences:
    """
    Read the user's preferences. Returns defaults when no row exists yet —
    we never 404 on prefs, the schema is "you always have defaults; the
    DB row is the override."
    """
    resp = (
        supabase.table("notification_preferences")
        .select("*")
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    rows = resp.data or []
    if not rows:
        return NotificationPreferences(**_DEFAULTS)
    return _row_to_prefs(rows[0])


def update_preferences(
    *,
    user_id: str,
    patch: NotificationPreferencesUpdate,
    supabase: Client,
) -> NotificationPreferences:
    """
    UPSERT the user's preferences. Absent fields keep existing values; the
    `clear_quiet_hours` sentinel forces the quiet window to NULL.
    """
    # Start from current state so a partial PUT doesn't reset the row.
    current = get_preferences(user_id=user_id, supabase=supabase)
    merged: dict[str, Any] = current.model_dump(mode="json")

    for field in (
        "daily_intake_reminder",
        "weekly_insights",
        "caution_alert",
        "sync_status",
        "streak",
        "quiet_hours_timezone",
    ):
        v = getattr(patch, field)
        if v is not None:
            merged[field] = v

    if patch.clear_quiet_hours:
        merged["quiet_hours_start"] = None
        merged["quiet_hours_end"] = None
    else:
        if patch.quiet_hours_start is not None:
            merged["quiet_hours_start"] = patch.quiet_hours_start.isoformat()
        if patch.quiet_hours_end is not None:
            merged["quiet_hours_end"] = patch.quiet_hours_end.isoformat()

    payload = {"user_id": user_id, **merged}
    # Coerce time fields to ISO strings for JSON over PostgREST.
    for k in ("quiet_hours_start", "quiet_hours_end"):
        v = payload.get(k)
        if isinstance(v, time_t):
            payload[k] = v.isoformat()

    supabase.table("notification_preferences").upsert(
        payload, on_conflict="user_id"
    ).execute()
    return get_preferences(user_id=user_id, supabase=supabase)


def list_devices(*, user_id: str, supabase: Client) -> list[DeviceRecord]:
    resp = (
        supabase.table("notification_devices")
        .select("*")
        .eq("user_id", user_id)
        .order("last_seen_at", desc=True)
        .execute()
    )
    return [DeviceRecord(**row) for row in (resp.data or [])]


def register_device(
    *,
    user_id: str,
    expo_push_token: str,
    platform: str,
    device_label: str | None,
    supabase: Client,
) -> DeviceRecord:
    """
    Idempotent register. UNIQUE(user_id, expo_push_token) means re-calling
    with the same token bumps last_seen_at instead of inserting a duplicate.
    """
    payload = {
        "user_id": user_id,
        "expo_push_token": expo_push_token,
        "platform": platform,
        "device_label": device_label,
        "last_seen_at": "now()",  # postgres-side now()
    }
    resp = (
        supabase.table("notification_devices")
        .upsert(payload, on_conflict="user_id,expo_push_token")
        .execute()
    )
    rows = resp.data or []
    if not rows:
        # Fall back to a select — some Supabase client versions don't return
        # the upserted row when no columns changed.
        sel = (
            supabase.table("notification_devices")
            .select("*")
            .eq("user_id", user_id)
            .eq("expo_push_token", expo_push_token)
            .limit(1)
            .execute()
        )
        rows = sel.data or []
    if not rows:
        raise RuntimeError("device upsert succeeded but row is unreachable")
    return DeviceRecord(**rows[0])


def delete_device(
    *,
    user_id: str,
    expo_push_token: str,
    supabase: Client,
) -> int:
    """Returns count of rows actually removed (0 or 1)."""
    resp = (
        supabase.table("notification_devices")
        .delete()
        .eq("user_id", user_id)
        .eq("expo_push_token", expo_push_token)
        .execute()
    )
    return len(resp.data or [])


# ─── outbound push (no route yet) ────────────────────────────────────────────
def send_to_user(
    *,
    user_id: str,
    title: str,
    body: str,
    data: dict[str, Any] | None = None,
    supabase: Client,
) -> dict[str, Any]:
    """
    Fan-out: send `title`/`body` to every registered token for the user.

    Returns {sent: N, failed: N, failures: [...]}. Never raises — the
    scheduler should treat individual token failures as info, not an outage.
    Tokens that Expo's API marks invalid should be deleted by the caller
    (left to the scheduler so this function stays pure-send).

    No /v1 route exposes this — it's called by the future cron job. The
    function is here so the cron job has a typed seam to call.
    """
    devices = list_devices(user_id=user_id, supabase=supabase)
    if not devices:
        return {"sent": 0, "failed": 0, "failures": []}

    messages = [
        {
            "to": d.expo_push_token,
            "title": title,
            "body": body,
            "sound": "default",
            "data": data or {},
        }
        for d in devices
    ]

    sent = 0
    failed = 0
    failures: list[dict[str, Any]] = []
    try:
        req = urllib.request.Request(
            EXPO_PUSH_API,
            data=json.dumps(messages).encode("utf-8"),
            headers={
                "accept": "application/json",
                "accept-encoding": "gzip, deflate",
                "content-type": "application/json",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=15) as resp:
            payload = json.loads(resp.read())
        # Expo returns {"data": [{"status": "ok" | "error", ...}, ...]}
        for i, ticket in enumerate(payload.get("data", [])):
            if ticket.get("status") == "ok":
                sent += 1
            else:
                failed += 1
                failures.append({
                    "token": devices[i].expo_push_token,
                    "ticket": ticket,
                })
    except (urllib.error.URLError, urllib.error.HTTPError, json.JSONDecodeError) as exc:
        logger.warning("Expo push API call failed: %s", exc)
        return {
            "sent": 0,
            "failed": len(devices),
            "failures": [{"reason": str(exc)}],
        }

    return {"sent": sent, "failed": failed, "failures": failures}
