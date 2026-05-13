/**
 * Push notification setup (B019).
 *
 * One job: ensure the device is permission-granted + has a registered Expo
 * push token in the backend's notification_devices table for the current
 * user. Everything else (deciding what to send, when to send) lives on the
 * server.
 *
 * Expo Go vs. dev build:
 *   - On iOS, expo-notifications works in Expo Go for both local and push.
 *   - On Android, push in Expo Go was dropped in SDK 53 — caller should
 *     gate on Platform.OS where push is required, but registration still
 *     succeeds (Expo issues a token; sends just don't deliver in Expo Go).
 *   - Without an EAS projectId in app.json, Expo prints a warning but still
 *     issues a legacy token. We pass projectId when present and fall back
 *     gracefully when not.
 *
 * Defensive: every public function returns rather than throws. A push
 * setup failure must never block the app from rendering.
 */
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import type { Session } from '@supabase/supabase-js';

import { registerNotificationDevice } from '@/lib/backend-api';

export interface RegisterResult {
  /** True when a token was obtained AND posted to the backend. */
  registered: boolean;
  /** Reason when registered=false. Useful for analytics, never user-facing. */
  reason?:
    | 'permission_denied'
    | 'platform_unavailable'
    | 'no_token'
    | 'no_session'
    | 'backend_failure';
  /** The token we registered, when registered=true. */
  token?: string;
}

/**
 * Resolve the Expo project ID from the runtime config. Required for new-style
 * tokens; legacy fallback works without it but produces a console warning.
 */
function resolveProjectId(): string | undefined {
  // expo-constants exposes the EAS project ID via expoConfig.extra.eas.projectId
  // when one is set in app.json or eas.json. Returns undefined otherwise.
  const eas = (Constants.expoConfig as any)?.extra?.eas;
  return typeof eas?.projectId === 'string' ? eas.projectId : undefined;
}

/**
 * Request permission + obtain an Expo push token. Returns null when the user
 * denied permission, the platform doesn't support push, or any internal call
 * threw. Never raises.
 */
export async function ensurePushToken(): Promise<string | null> {
  if (Platform.OS === 'web') return null;

  try {
    const existing = await Notifications.getPermissionsAsync();
    let status = existing.status;
    if (status !== 'granted') {
      const requested = await Notifications.requestPermissionsAsync();
      status = requested.status;
    }
    if (status !== 'granted') return null;

    const projectId = resolveProjectId();
    const tokenResp = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined,
    );
    return tokenResp.data || null;
  } catch (e) {
    // Never let a notification-stack misconfiguration crash app boot. The
    // most common failure here is "device is a simulator" or "no APNs key";
    // both should silently disable push, not block the user.
    if (__DEV__) console.warn('[push] ensurePushToken failed:', e);
    return null;
  }
}

/**
 * End-to-end: ensure permission + token, then POST it to the backend.
 *
 * Idempotent — calling on every app boot just bumps last_seen_at on the
 * existing notification_devices row (UNIQUE(user_id, expo_push_token)).
 */
export async function registerPushDevice(
  session: Session | null,
  deviceLabel?: string | null,
): Promise<RegisterResult> {
  if (!session) return { registered: false, reason: 'no_session' };
  if (Platform.OS === 'web') return { registered: false, reason: 'platform_unavailable' };

  const token = await ensurePushToken();
  if (!token) {
    // No way to disambiguate denied vs. unavailable from getExpoPushTokenAsync
    // alone — re-check permission status to label the reason for analytics.
    try {
      const perm = await Notifications.getPermissionsAsync();
      if (perm.status !== 'granted') return { registered: false, reason: 'permission_denied' };
    } catch {
      // Ignore — fall through to no_token
    }
    return { registered: false, reason: 'no_token' };
  }

  try {
    await registerNotificationDevice(session, {
      expo_push_token: token,
      platform: Platform.OS as 'ios' | 'android',
      device_label: deviceLabel ?? null,
    });
    return { registered: true, token };
  } catch (e) {
    if (__DEV__) console.warn('[push] backend registration failed:', e);
    return { registered: false, reason: 'backend_failure', token };
  }
}
