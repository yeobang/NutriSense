-- =============================================================================
-- Migration: 20260513000100_notification_preferences
-- Purpose  : Per-user push notification preferences + per-device token registry
--            (B019). Settings.tsx had three local-state-only toggles; this
--            migration is the persistence layer + multi-device push token
--            store the backend / scheduler will read.
-- =============================================================================

-- ─── notification_preferences ────────────────────────────────────────────────
-- One row per user. Topics are explicit boolean columns rather than JSONB so
-- queries like "select all users with daily_intake_reminder enabled" are an
-- index scan, not a JSONB filter. Quiet-hours window stored as TIME (local).
CREATE TABLE IF NOT EXISTS public.notification_preferences (
    user_id                  UUID         PRIMARY KEY
                                          REFERENCES public.profiles(id) ON DELETE CASCADE,

    -- Per-topic opt-in. Defaults match settings.tsx initial state where
    -- present, false otherwise.
    daily_intake_reminder    BOOLEAN      NOT NULL DEFAULT TRUE,
    weekly_insights          BOOLEAN      NOT NULL DEFAULT TRUE,
    caution_alert            BOOLEAN      NOT NULL DEFAULT FALSE,
    sync_status              BOOLEAN      NOT NULL DEFAULT FALSE,
    streak                   BOOLEAN      NOT NULL DEFAULT FALSE,

    -- Quiet hours — when set, the scheduler skips delivery within the window.
    -- NULL/NULL means no quiet hours (fire any time).
    quiet_hours_start        TIME         NULL,
    quiet_hours_end          TIME         NULL,
    -- IANA timezone for resolving the quiet window. Defaults to KST since
    -- KR is the launch market; clients can override at first save.
    quiet_hours_timezone     TEXT         NOT NULL DEFAULT 'Asia/Seoul',

    created_at               TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at               TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    -- Quiet window must be either fully set or fully NULL — half-set is a bug.
    CHECK (
        (quiet_hours_start IS NULL AND quiet_hours_end IS NULL)
        OR (quiet_hours_start IS NOT NULL AND quiet_hours_end IS NOT NULL)
    )
);

COMMENT ON TABLE public.notification_preferences IS
    'Per-user push opt-in flags + quiet hours window. One row per user, '
    'created lazily on first PUT. RLS: user reads/writes own row only.';

CREATE INDEX IF NOT EXISTS idx_notification_preferences_daily_intake
    ON public.notification_preferences (daily_intake_reminder)
    WHERE daily_intake_reminder = TRUE;

-- ─── notification_devices ────────────────────────────────────────────────────
-- One row per (user, expo_push_token). A user can have multiple devices —
-- the scheduler fans out to each token. Tokens rotate (new dev build, app
-- reinstall) so we use the token itself as a uniqueness key, not the device
-- model. last_seen_at + platform let us prune stale entries later.
CREATE TABLE IF NOT EXISTS public.notification_devices (
    id                  UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID         NOT NULL
                                     REFERENCES public.profiles(id) ON DELETE CASCADE,
    -- Expo push tokens are 'ExponentPushToken[xxx]' strings. ~40-100 chars.
    expo_push_token     TEXT         NOT NULL,
    platform            TEXT         NOT NULL
                                     CHECK (platform IN ('ios', 'android', 'web')),
    -- Optional human-readable device label (e.g. "iPhone 15 Pro") — useful
    -- in user-facing "trusted devices" UI later. Not required.
    device_label        TEXT         NULL,

    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    last_seen_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    UNIQUE (user_id, expo_push_token)
);

COMMENT ON TABLE public.notification_devices IS
    'Registered Expo push tokens per user. Multiple rows per user when the '
    'user has multiple devices. Token uniqueness scoped to user_id so the '
    'same token re-registered later just bumps last_seen_at via upsert.';

CREATE INDEX IF NOT EXISTS idx_notification_devices_user
    ON public.notification_devices (user_id);

-- ─── updated_at trigger ──────────────────────────────────────────────────────
-- Reuse the IMMUTABLE trigger pattern from migration 20260504000400.
CREATE OR REPLACE FUNCTION public.notification_preferences_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS notification_preferences_updated_at ON public.notification_preferences;
CREATE TRIGGER notification_preferences_updated_at
    BEFORE UPDATE ON public.notification_preferences
    FOR EACH ROW
    EXECUTE FUNCTION public.notification_preferences_set_updated_at();

-- ─── RLS ─────────────────────────────────────────────────────────────────────
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_devices ENABLE ROW LEVEL SECURITY;

-- preferences: user reads + writes own row.
CREATE POLICY "notification_preferences_select_own"
    ON public.notification_preferences
    FOR SELECT
    TO authenticated
    USING (user_id = auth.uid());

CREATE POLICY "notification_preferences_insert_own"
    ON public.notification_preferences
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = auth.uid());

CREATE POLICY "notification_preferences_update_own"
    ON public.notification_preferences
    FOR UPDATE
    TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

-- devices: user reads + manages own tokens.
CREATE POLICY "notification_devices_select_own"
    ON public.notification_devices
    FOR SELECT
    TO authenticated
    USING (user_id = auth.uid());

CREATE POLICY "notification_devices_insert_own"
    ON public.notification_devices
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = auth.uid());

CREATE POLICY "notification_devices_update_own"
    ON public.notification_devices
    FOR UPDATE
    TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

CREATE POLICY "notification_devices_delete_own"
    ON public.notification_devices
    FOR DELETE
    TO authenticated
    USING (user_id = auth.uid());

-- service_role bypasses RLS for the scheduler / send endpoint.

-- ─── retention policy entries ────────────────────────────────────────────────
-- notification_devices: prune entries we haven't seen in 90 days. The token
-- has likely rotated or the user uninstalled. notification_preferences:
-- keep forever — it's user-set state, cascade-deleted only on account delete.
INSERT INTO public.retention_policy (table_name, ttl_days, age_column, rationale)
VALUES
    ('notification_devices', 90, 'last_seen_at',
     'Stale Expo push tokens are useless and cost FCM/APNs invalid-token errors. '
     'Token re-registers on next app open if the user is still active.'),
    ('notification_preferences', NULL, 'updated_at',
     'User-set notification preferences. Keep forever; cascade-deleted only '
     'via account delete (B015).')
ON CONFLICT (table_name) DO NOTHING;
