"""
Route + service tests for B019 notification preferences and device registry.

The service layer is patched at the route module so the tests never touch
Supabase or hit Expo's push API. Coverage targets:

  - GET preferences returns defaults when the service has no row yet.
  - PUT preferences round-trips a partial update.
  - POST devices (register) and DELETE devices (unregister) call the
    service with the user_id derived from the JWT (NEVER from the body).
  - DELETE accepts URL-encoded Expo push tokens (the '[' and ']' must be
    decoded server-side because Expo tokens contain them).
  - send_to_user() service function: happy path + Expo failure ticket
    propagation. Hits the urllib seam with a stub.
"""

from __future__ import annotations

from datetime import datetime, time, timezone
from unittest.mock import patch

import pytest

from app.schemas.notifications import (
    DeviceRecord,
    NotificationPreferences,
)


PREFS_ENDPOINT = "/v1/notifications/preferences"
DEVICES_ENDPOINT = "/v1/notifications/devices"

MOCK_USER_ID = "00000000-0000-0000-0000-000000000001"
SAMPLE_TOKEN = "ExponentPushToken[ABCdef123]"
SAMPLE_TOKEN_ENCODED = "ExponentPushToken%5BABCdef123%5D"


def _device_row(token: str = SAMPLE_TOKEN, label: str | None = "iPhone 15 Pro") -> DeviceRecord:
    now = datetime(2026, 5, 13, 12, 0, tzinfo=timezone.utc)
    return DeviceRecord(
        id="00000000-0000-0000-0000-0000000000aa",
        expo_push_token=token,
        platform="ios",
        device_label=label,
        created_at=now,
        last_seen_at=now,
    )


# ─── preferences ─────────────────────────────────────────────────────────────


class TestPreferences:
    @patch("app.api.routes.notifications.get_preferences")
    def test_get_returns_defaults_when_no_row(self, mock_get, auth_client):
        mock_get.return_value = NotificationPreferences()
        resp = auth_client.get(PREFS_ENDPOINT)
        assert resp.status_code == 200
        body = resp.json()
        # Defaults straight from the schema — pinned so a default flip is
        # caught by tests, not by user surprise.
        assert body["daily_intake_reminder"] is True
        assert body["weekly_insights"] is True
        assert body["caution_alert"] is False
        assert body["quiet_hours_timezone"] == "Asia/Seoul"
        # User_id taken from JWT, not the request — service is called with
        # MOCK_USER_ID, never with anything from the URL or body.
        kwargs = mock_get.call_args.kwargs
        assert kwargs["user_id"] == MOCK_USER_ID

    @patch("app.api.routes.notifications.update_preferences")
    def test_put_partial_update_calls_service_with_patch(self, mock_update, auth_client):
        # Service returns the new state; route just propagates.
        mock_update.return_value = NotificationPreferences(
            daily_intake_reminder=False,
            caution_alert=True,
            quiet_hours_start=time(22, 0),
            quiet_hours_end=time(7, 0),
        )
        resp = auth_client.put(
            PREFS_ENDPOINT,
            json={
                "daily_intake_reminder": False,
                "caution_alert": True,
                "quiet_hours_start": "22:00:00",
                "quiet_hours_end": "07:00:00",
            },
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["daily_intake_reminder"] is False
        assert body["caution_alert"] is True
        assert body["quiet_hours_start"] == "22:00:00"
        # Service was called with the user_id from the JWT and a patch with
        # only the supplied fields — absent fields stay None on the patch.
        kwargs = mock_update.call_args.kwargs
        assert kwargs["user_id"] == MOCK_USER_ID
        patch_obj = kwargs["patch"]
        assert patch_obj.daily_intake_reminder is False
        assert patch_obj.caution_alert is True
        assert patch_obj.streak is None  # absent in body, stays None

    @patch("app.api.routes.notifications.update_preferences")
    def test_put_clear_quiet_hours_sentinel_propagates(self, mock_update, auth_client):
        mock_update.return_value = NotificationPreferences()
        resp = auth_client.put(PREFS_ENDPOINT, json={"clear_quiet_hours": True})
        assert resp.status_code == 200
        kwargs = mock_update.call_args.kwargs
        assert kwargs["patch"].clear_quiet_hours is True


# ─── devices ─────────────────────────────────────────────────────────────────


class TestDevices:
    @patch("app.api.routes.notifications.list_devices")
    def test_get_lists_user_devices(self, mock_list, auth_client):
        mock_list.return_value = [_device_row()]
        resp = auth_client.get(DEVICES_ENDPOINT)
        assert resp.status_code == 200
        body = resp.json()
        assert "devices" in body
        assert len(body["devices"]) == 1
        assert body["devices"][0]["expo_push_token"] == SAMPLE_TOKEN
        # User_id from JWT.
        assert mock_list.call_args.kwargs["user_id"] == MOCK_USER_ID

    @patch("app.api.routes.notifications.register_device")
    def test_post_register_idempotent(self, mock_register, auth_client):
        mock_register.return_value = _device_row()
        resp = auth_client.post(
            DEVICES_ENDPOINT,
            json={
                "expo_push_token": SAMPLE_TOKEN,
                "platform": "ios",
                "device_label": "iPhone 15 Pro",
            },
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["expo_push_token"] == SAMPLE_TOKEN
        assert body["platform"] == "ios"
        kwargs = mock_register.call_args.kwargs
        assert kwargs["user_id"] == MOCK_USER_ID
        assert kwargs["expo_push_token"] == SAMPLE_TOKEN
        assert kwargs["platform"] == "ios"
        assert kwargs["device_label"] == "iPhone 15 Pro"

    def test_post_rejects_short_token(self, auth_client):
        resp = auth_client.post(
            DEVICES_ENDPOINT,
            json={"expo_push_token": "x", "platform": "ios"},
        )
        # Pydantic min_length=10 → 422 from the global validation handler.
        assert resp.status_code == 422

    def test_post_rejects_unknown_platform(self, auth_client):
        resp = auth_client.post(
            DEVICES_ENDPOINT,
            json={"expo_push_token": SAMPLE_TOKEN, "platform": "blackberry"},
        )
        assert resp.status_code == 422

    @patch("app.api.routes.notifications.delete_device")
    def test_delete_decodes_url_encoded_token(self, mock_delete, auth_client):
        mock_delete.return_value = 1
        resp = auth_client.delete(f"{DEVICES_ENDPOINT}/{SAMPLE_TOKEN_ENCODED}")
        assert resp.status_code == 204
        # Service receives the DECODED form so the SQL filter actually matches.
        assert mock_delete.call_args.kwargs["expo_push_token"] == SAMPLE_TOKEN
        assert mock_delete.call_args.kwargs["user_id"] == MOCK_USER_ID


# ─── send_to_user (service-only, no route) ───────────────────────────────────


class TestSendToUser:
    """The service function used by the (future) scheduler — no /v1 route."""

    def test_send_returns_zero_when_no_devices(self, monkeypatch):
        from app.services import notifications_service as svc

        monkeypatch.setattr(svc, "list_devices", lambda **_: [])
        result = svc.send_to_user(
            user_id=MOCK_USER_ID,
            title="t",
            body="b",
            supabase=None,
        )
        assert result == {"sent": 0, "failed": 0, "failures": []}

    def test_send_aggregates_expo_ticket_results(self, monkeypatch):
        from app.services import notifications_service as svc

        device_a = _device_row(token=SAMPLE_TOKEN)
        device_b = _device_row(token="ExponentPushToken[ZZZ]")
        monkeypatch.setattr(svc, "list_devices", lambda **_: [device_a, device_b])

        # Fake urlopen returning one OK ticket + one error ticket.
        class FakeResp:
            def __init__(self, body): self._body = body
            def __enter__(self): return self
            def __exit__(self, *a): return False
            def read(self): return self._body

        captured: dict = {}

        def fake_urlopen(req, timeout):
            captured["url"] = req.full_url
            captured["body"] = req.data
            return FakeResp(
                b'{"data":[{"status":"ok","id":"t1"},{"status":"error","message":"DeviceNotRegistered"}]}'
            )

        monkeypatch.setattr(svc.urllib.request, "urlopen", fake_urlopen)
        result = svc.send_to_user(
            user_id=MOCK_USER_ID,
            title="t",
            body="b",
            data={"foo": "bar"},
            supabase=None,
        )
        assert result["sent"] == 1
        assert result["failed"] == 1
        assert result["failures"][0]["token"] == "ExponentPushToken[ZZZ]"
        assert captured["url"] == svc.EXPO_PUSH_API
        # Sanity: payload is a JSON list with both tokens.
        import json as _json
        payload = _json.loads(captured["body"].decode("utf-8"))
        assert len(payload) == 2
        assert payload[0]["to"] == SAMPLE_TOKEN
        assert payload[0]["data"] == {"foo": "bar"}

    def test_send_swallows_network_errors(self, monkeypatch):
        from app.services import notifications_service as svc

        monkeypatch.setattr(svc, "list_devices", lambda **_: [_device_row()])

        def boom(req, timeout):
            raise svc.urllib.error.URLError("connection refused")

        monkeypatch.setattr(svc.urllib.request, "urlopen", boom)
        result = svc.send_to_user(
            user_id=MOCK_USER_ID,
            title="t",
            body="b",
            supabase=None,
        )
        assert result["sent"] == 0
        assert result["failed"] == 1
        assert "connection refused" in result["failures"][0]["reason"]
