-- =============================================================================
-- Migration: 20260512000100_user_consents_and_profile_audit
-- Purpose  : Close B016 (maturity-backlog#7-privacy--consent, #11-audit--ops).
--            PIPA (개인정보 보호법) / GDPR / 식약처 audit expectations:
--              (1) we must be able to show WHEN a user agreed to WHICH
--                  version of WHICH scope (ToS, privacy policy, health data
--                  processing, etc.) — a single accepted_at on the row is
--                  not enough.
--              (2) every mutation of the health-sensitive profile fields
--                  (conditions, medications, allergies, pregnancy_status,
--                  height_cm, weight_kg, life_stage, training_*, etc.)
--                  must produce an append-only audit row so a regulator
--                  or the user themselves can replay what changed.
--
--            Both tables are APPEND-ONLY by convention — the backend never
--            UPDATEs or DELETEs from them. Withdrawals of consent are
--            recorded as NEW rows with action='withdrawn'. Profile audit
--            rows are written exclusively by the trigger; service-role can
--            backfill but never modify.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- USER_CONSENTS — append-only consent log.
-- One row per (user, scope, version, action) event. Current state of a
-- consent = latest action row for (user_id, scope, version), ordered by
-- recorded_at desc.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_consents (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,

    -- Free-form version string, e.g. "tos-v3", "privacy-2026-05", "health-v1".
    -- We do NOT enumerate here because version copy lives outside the DB —
    -- the front-end ships a version constant alongside the consent screen.
    version         TEXT        NOT NULL,

    -- Controlled vocabulary. Add new scopes here when new consent surfaces
    -- ship; never reuse a code for a different meaning.
    --   terms_of_service       — required app-wide ToS
    --   privacy_policy         — required privacy notice
    --   health_data_processing — PIPA 민감정보 처리 동의 (health data is
    --                            sensitive per PIPA §23 / GDPR Art. 9)
    --   wearable_sync          — opt-in to Apple Health / Garmin sync
    --   ai_explanation         — opt-in to AI-generated commentary
    --   marketing_email        — purely optional marketing channel
    scope           TEXT        NOT NULL CHECK (scope IN (
        'terms_of_service',
        'privacy_policy',
        'health_data_processing',
        'wearable_sync',
        'ai_explanation',
        'marketing_email'
    )),

    -- Two-value event log. Withdrawal is a new row, not an UPDATE.
    action          TEXT        NOT NULL CHECK (action IN ('accepted', 'withdrawn')),

    recorded_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Optional context for legal traceability. Captured by the backend
    -- from the request, NEVER trusted from the client body.
    ip_address      INET,
    user_agent      TEXT
);

CREATE INDEX IF NOT EXISTS idx_user_consents_user_scope
    ON public.user_consents (user_id, scope, recorded_at DESC);

COMMENT ON TABLE public.user_consents IS
    'Append-only consent log per PIPA / GDPR. One row per (user, scope, version, action) event. '
    'Current state of any consent = latest action for that (user, scope, version) ordered by recorded_at desc. '
    'NEVER UPDATE or DELETE rows — withdrawal is a new row with action=withdrawn.';

-- ---------------------------------------------------------------------------
-- PROFILE_AUDIT_LOG — append-only diff log for profiles mutations.
-- Trigger below writes one row per changed field per UPDATE.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profile_audit_log (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    field           TEXT        NOT NULL,
    -- JSONB so array fields (conditions[], medications[], allergies[]) are
    -- represented faithfully, NOT joined into a single string.
    old_value       JSONB,
    new_value       JSONB,
    changed_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Where the change originated. trigger=TG_OP from the trigger itself
    -- (almost always 'UPDATE'). Backend services can pass a session_id /
    -- request_id via SET LOCAL custom GUCs in the future.
    source          TEXT        NOT NULL DEFAULT 'trigger'
);

CREATE INDEX IF NOT EXISTS idx_profile_audit_log_user_time
    ON public.profile_audit_log (user_id, changed_at DESC);

COMMENT ON TABLE public.profile_audit_log IS
    'Append-only diff of every change to a tracked profiles field. Written by the public.log_profile_audit trigger on UPDATE. '
    'JSONB shape preserves arrays (conditions[] etc.) faithfully. NEVER UPDATE or DELETE rows.';

-- ---------------------------------------------------------------------------
-- TRIGGER — log_profile_audit.
-- Runs on every UPDATE to public.profiles. Emits one audit row per tracked
-- field whose value differed. Uses to_jsonb on OLD/NEW to handle arrays
-- and nulls correctly. SECURITY DEFINER so the trigger writes even when
-- the calling user wouldn't have INSERT rights via RLS.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.log_profile_audit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    tracked_fields TEXT[] := ARRAY[
        'conditions',
        'medications',
        'allergies',
        'pregnancy_status',
        'date_of_birth',
        'gender',
        'height_cm',
        'weight_kg',
        'training_type',
        'training_frequency_per_week',
        'training_intensity_preference',
        'life_stage',
        'reference_source',
        'goals'
    ];
    field_name  TEXT;
    old_jsonb   JSONB;
    new_jsonb   JSONB;
BEGIN
    -- to_jsonb on a row returns an object — index by key to extract.
    FOREACH field_name IN ARRAY tracked_fields LOOP
        old_jsonb := to_jsonb(OLD) -> field_name;
        new_jsonb := to_jsonb(NEW) -> field_name;
        IF old_jsonb IS DISTINCT FROM new_jsonb THEN
            INSERT INTO public.profile_audit_log (user_id, field, old_value, new_value, source)
            VALUES (NEW.id, field_name, old_jsonb, new_jsonb, 'trigger');
        END IF;
    END LOOP;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_audit_trigger ON public.profiles;
CREATE TRIGGER profiles_audit_trigger
AFTER UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.log_profile_audit();

-- ---------------------------------------------------------------------------
-- RLS — users read their own rows; only service_role writes.
-- ---------------------------------------------------------------------------
ALTER TABLE public.user_consents     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile_audit_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "user_consents_select_own"
    ON public.user_consents
    FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "profile_audit_log_select_own"
    ON public.profile_audit_log
    FOR SELECT
    USING (auth.uid() = user_id);

-- service_role writes are implicit (RLS doesn't apply); no explicit policy
-- needed. We deliberately do NOT add UPDATE or DELETE policies for any
-- role — both tables stay append-only by convention.

COMMENT ON FUNCTION public.log_profile_audit() IS
    'Append-only diff trigger for public.profiles. Emits one profile_audit_log row per tracked field per UPDATE. '
    'SECURITY DEFINER so the trigger writes even when the calling role lacks INSERT on profile_audit_log via RLS.';
