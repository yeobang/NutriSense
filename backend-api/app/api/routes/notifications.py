"""
Notification preferences + device routes (B019).

  GET    /v1/notifications/preferences          — read prefs (defaults if no row)
  PUT    /v1/notifications/preferences          — partial update / upsert
  GET    /v1/notifications/devices              — list registered tokens
  POST   /v1/notifications/devices              — register or refresh a token
  DELETE /v1/notifications/devices/{token}      — unregister (logout / rotation)

All routes require a valid JWT; user_id is taken from the token, never the
body, so a user cannot read or mutate another account's notification state.
"""

from __future__ import annotations

import logging
from urllib.parse import unquote

from fastapi import APIRouter, status
from fastapi.responses import Response

from app.core.auth import CurrentUserId
from app.core.supabase import get_supabase
from app.schemas.notifications import (
    DeviceListResponse,
    DeviceRecord,
    DeviceRegisterRequest,
    NotificationPreferences,
    NotificationPreferencesUpdate,
)
from app.services.notifications_service import (
    delete_device,
    get_preferences,
    list_devices,
    register_device,
    update_preferences,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get(
    "/preferences",
    response_model=NotificationPreferences,
    summary="Read notification preferences (defaults when no row exists yet)",
)
async def read_preferences(user_id: CurrentUserId) -> NotificationPreferences:
    return get_preferences(user_id=user_id, supabase=get_supabase())


@router.put(
    "/preferences",
    response_model=NotificationPreferences,
    summary="Update notification preferences (partial; absent fields keep current values)",
)
async def write_preferences(
    body: NotificationPreferencesUpdate,
    user_id: CurrentUserId,
) -> NotificationPreferences:
    return update_preferences(
        user_id=user_id, patch=body, supabase=get_supabase()
    )


@router.get(
    "/devices",
    response_model=DeviceListResponse,
    summary="List the user's registered Expo push tokens",
)
async def read_devices(user_id: CurrentUserId) -> DeviceListResponse:
    return DeviceListResponse(
        devices=list_devices(user_id=user_id, supabase=get_supabase())
    )


@router.post(
    "/devices",
    response_model=DeviceRecord,
    status_code=status.HTTP_200_OK,
    summary="Register or refresh an Expo push token (idempotent per token)",
)
async def write_device(
    body: DeviceRegisterRequest,
    user_id: CurrentUserId,
) -> DeviceRecord:
    return register_device(
        user_id=user_id,
        expo_push_token=body.expo_push_token,
        platform=body.platform,
        device_label=body.device_label,
        supabase=get_supabase(),
    )


@router.delete(
    "/devices/{token}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Unregister a push token (logout, rotation, or user-initiated wipe)",
)
async def remove_device(token: str, user_id: CurrentUserId) -> Response:
    # Expo tokens contain '[' / ']' which the client must url-encode; decode here.
    decoded = unquote(token)
    delete_device(
        user_id=user_id, expo_push_token=decoded, supabase=get_supabase(),
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
