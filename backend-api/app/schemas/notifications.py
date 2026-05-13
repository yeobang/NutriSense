"""
Notification schemas (B019).

Contracts for /v1/notifications/preferences (per-user prefs) and
/v1/notifications/devices (per-device Expo push tokens). Mirrors the
column shape of supabase/migrations/20260513000100_notification_preferences.sql.
"""

from __future__ import annotations

from datetime import datetime, time
from typing import Literal

from pydantic import BaseModel, Field


# Quiet-hours TIME values are HH:MM strings in JSON. Pydantic handles the
# coercion to/from Python time when both sides cooperate.

NotificationPlatform = Literal["ios", "android", "web"]


class NotificationPreferences(BaseModel):
    """GET / PUT response for /v1/notifications/preferences."""

    daily_intake_reminder: bool = Field(
        True,
        description="Daily push asking the user to log today's stack.",
    )
    weekly_insights: bool = Field(
        True,
        description="Weekly summary of recovery + stack patterns.",
    )
    caution_alert: bool = Field(
        False,
        description=(
            "Push when the recovery analyzer flags a multi-day caution signal "
            "(e.g. HRV below baseline 3 days in a row)."
        ),
    )
    sync_status: bool = Field(
        False,
        description="Push when wearable sync hasn't completed in >24h.",
    )
    streak: bool = Field(
        False,
        description="Push when a logging streak is at risk of breaking.",
    )
    quiet_hours_start: time | None = Field(
        None,
        description="Local time after which deliveries are deferred. NULL = no quiet window.",
    )
    quiet_hours_end: time | None = Field(
        None,
        description="Local time deliveries resume. Required when start is set.",
    )
    quiet_hours_timezone: str = Field(
        "Asia/Seoul",
        description="IANA timezone for resolving the quiet window.",
    )


class NotificationPreferencesUpdate(BaseModel):
    """PUT body — partial update; absent fields keep existing values."""

    daily_intake_reminder: bool | None = None
    weekly_insights: bool | None = None
    caution_alert: bool | None = None
    sync_status: bool | None = None
    streak: bool | None = None
    quiet_hours_start: time | None = None
    quiet_hours_end: time | None = None
    quiet_hours_timezone: str | None = None
    # Sentinel for "explicitly clear quiet hours" — set both start and end
    # to None on the request body and pass clear_quiet_hours=True.
    clear_quiet_hours: bool = Field(
        False,
        description=(
            "When True, force quiet_hours_start + quiet_hours_end to NULL "
            "regardless of the values in those fields. Use to disable quiet "
            "hours via PUT without ambiguity vs 'field not included.'"
        ),
    )


class DeviceRecord(BaseModel):
    """One registered Expo push token for the user."""

    id: str
    expo_push_token: str
    platform: NotificationPlatform
    device_label: str | None = None
    created_at: datetime
    last_seen_at: datetime


class DeviceRegisterRequest(BaseModel):
    """POST body — register or refresh a token. Idempotent per (user, token)."""

    expo_push_token: str = Field(
        min_length=10,
        max_length=200,
        description="Expo push token in the form 'ExponentPushToken[xxx]'.",
    )
    platform: NotificationPlatform
    device_label: str | None = Field(None, max_length=100)


class DeviceListResponse(BaseModel):
    devices: list[DeviceRecord]
