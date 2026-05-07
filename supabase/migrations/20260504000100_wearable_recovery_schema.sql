-- =============================================================================
-- Migration: 20260504000100_wearable_recovery_schema
-- Purpose  : Recovery / wearable stream introduced by the 2026-05-04 product
--            direction pivot. Adds three tables that own Apple HealthKit (and
--            future Garmin / Strava) ingestion + per-day rollups + per-day
--            recovery analyzer output.
-- Author   : Claude Code
-- Date     : 2026-05-04
--
-- Context (see docs/product/wearable-recovery-spec.md):
--   - Mobile rolls up HealthKit per-minute samples locally; backend NEVER
--     receives raw streams. Only per-day rollups land here.
--   - Recovery analyzer is deterministic; runs against rollups + baselines +
--     recent state and emits a recovery_summary.
--   - Per-user baseline (28-day window for sleep / RHR / HRV; 7-day for
--     training-load proxy) is stored alongside the rollup so the analyzer
--     can replay any past day.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- WEARABLE_CONNECTIONS
-- One row per (user_id, source) pair. Tracks scope status + last-sync
-- timestamps. Future: Garmin / Strava / Whoop are additional source values.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.wearable_connections (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,

    -- Currently 'apple_health' only. Add 'garmin' / 'strava' / etc post-first-open.
    source          TEXT        NOT NULL CHECK (source IN ('apple_health')),

    -- Per-scope grant state. Each scope is granted | denied | unavailable.
    -- Stored as JSONB so adding a new scope (e.g. respiration) doesn't need
    -- a schema migration.
    -- Shape: {"sleep":"granted","heart_rate":"granted","resting_heart_rate":"granted",
    --         "hrv":"granted","workouts":"granted","respiration":"unavailable"}
    scope_status    JSONB       NOT NULL DEFAULT '{}'::jsonb,

    last_synced_at  TIMESTAMPTZ,
    -- Most recent sync attempt regardless of success.
    last_attempted_at TIMESTAMPTZ,
    -- Most recent failure message (for "Last sync failed: X" UI).
    last_error      TEXT,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (user_id, source)
);

CREATE INDEX IF NOT EXISTS idx_wearable_connections_user_id
    ON public.wearable_connections (user_id);

COMMENT ON TABLE public.wearable_connections IS
    'Per-user wearable source connection state. One row per (user_id, source). '
    'Tracks per-scope HealthKit (or future Garmin/Strava) grant status and last sync.';

-- ---------------------------------------------------------------------------
-- WEARABLE_DAILY_METRICS
-- Per-day rollup of HealthKit signals. Mobile computes the rollup locally
-- from per-minute samples; backend persists ONLY the rollup. Per-minute
-- biometric data never lands here.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.wearable_daily_metrics (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    source          TEXT        NOT NULL CHECK (source IN ('apple_health')),

    -- The day this rollup represents. Stored as DATE (timezone-naive); the
    -- mobile app computes "user-local day" before POSTing.
    metric_date     DATE        NOT NULL,

    -- Median / total values. NULL when the user has the scope denied
    -- or no samples for the day. Recovery analyzer treats NULL as missing.
    sleep_hours             NUMERIC,        -- total sleep duration
    resting_hr_bpm          NUMERIC,        -- median RHR for the day
    hrv_sdnn_ms             NUMERIC,        -- median HRV (SDNN) for the day
    respiration_rate        NUMERIC,        -- median respiration rate (optional)

    -- Workouts summary. Shape: {"count": N, "total_minutes": N, "intensity_proxy": N}
    -- intensity_proxy = sum(duration_min × avg_hr_normalized). Used by training-load.
    workouts_summary        JSONB       NOT NULL DEFAULT '{}'::jsonb,

    -- Training-load proxy aggregated over 7 trailing days, computed mobile-side.
    -- Snapshot value at metric_date for fast baseline comparison.
    training_load_7d        NUMERIC,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (user_id, source, metric_date)
);

CREATE INDEX IF NOT EXISTS idx_wearable_daily_metrics_user_date
    ON public.wearable_daily_metrics (user_id, metric_date DESC);

COMMENT ON TABLE public.wearable_daily_metrics IS
    'Per-day rollup of wearable signals. Backend never persists per-minute samples. '
    'NULL on a metric column means missing or scope-denied for that day.';

-- ---------------------------------------------------------------------------
-- RECOVERY_SUMMARIES
-- Per-day deterministic recovery analyzer output. One row per (user_id, date)
-- as_of pair. Includes baseline snapshot used for the comparison so the result
-- is replayable.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.recovery_summaries (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,

    -- The day this summary represents.
    as_of           DATE        NOT NULL,

    -- 'strained' | 'balanced' | 'fresh' | 'insufficient_data'
    recovery_status TEXT        NOT NULL
                        CHECK (recovery_status IN ('strained', 'balanced', 'fresh', 'insufficient_data')),

    -- 'low' | 'medium' | 'high'
    uncertainty_level TEXT      NOT NULL DEFAULT 'medium'
                        CHECK (uncertainty_level IN ('low', 'medium', 'high')),

    -- Caution-signal codes per wearable-recovery-spec.md vocabulary.
    -- Shape: [{"code":"RHR_ELEVATED","delta_pct":7.7,"severity":"caution"}, ...]
    caution_signals JSONB       NOT NULL DEFAULT '[]'::jsonb,

    -- Lifestyle suggested focus areas (NOT supplement codes).
    -- Shape: ["sleep","hydration","training_intensity"]
    suggested_focus_areas JSONB NOT NULL DEFAULT '[]'::jsonb,

    -- 'consistent' | 'divergent' | 'neutral' — alignment of subjective state
    -- with deterministic caution signals.
    subjective_state_alignment TEXT NOT NULL DEFAULT 'neutral'
                        CHECK (subjective_state_alignment IN ('consistent', 'divergent', 'neutral')),

    -- ["respiration_unavailable", ...]
    missing_data_warnings JSONB NOT NULL DEFAULT '[]'::jsonb,

    -- Snapshot of metrics + baselines at analyzer-run time (replay support).
    -- Shape mirrors the input contract in wearable-recovery-spec.md.
    input_snapshot  JSONB       NOT NULL,

    -- Pinned engine version. Currently 'recovery-1.0.0'.
    rules_version   TEXT        NOT NULL,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (user_id, as_of)
);

CREATE INDEX IF NOT EXISTS idx_recovery_summaries_user_asof
    ON public.recovery_summaries (user_id, as_of DESC);

COMMENT ON TABLE public.recovery_summaries IS
    'Per-day deterministic recovery analyzer output. Replayable via input_snapshot + rules_version.';

-- =============================================================================
-- RLS — every user reads their own rows; service_role writes everything.
-- =============================================================================

ALTER TABLE public.wearable_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wearable_daily_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recovery_summaries ENABLE ROW LEVEL SECURITY;

-- wearable_connections: user reads own; user can update sync timestamps via
-- the mobile app (PATCH); service_role owns all writes including initial INSERT.
CREATE POLICY "wearable_connections_select_own"
    ON public.wearable_connections
    FOR SELECT TO authenticated
    USING (user_id = auth.uid());

-- wearable_daily_metrics: read-only for authenticated; service_role writes.
-- Mobile POSTs rollups to backend, backend writes via service_role.
CREATE POLICY "wearable_daily_metrics_select_own"
    ON public.wearable_daily_metrics
    FOR SELECT TO authenticated
    USING (user_id = auth.uid());

-- recovery_summaries: read-only for authenticated; service_role writes.
CREATE POLICY "recovery_summaries_select_own"
    ON public.recovery_summaries
    FOR SELECT TO authenticated
    USING (user_id = auth.uid());

-- =============================================================================
-- updated_at triggers
-- =============================================================================

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_wearable_connections_updated_at ON public.wearable_connections;
CREATE TRIGGER trg_wearable_connections_updated_at
    BEFORE UPDATE ON public.wearable_connections
    FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_wearable_daily_metrics_updated_at ON public.wearable_daily_metrics;
CREATE TRIGGER trg_wearable_daily_metrics_updated_at
    BEFORE UPDATE ON public.wearable_daily_metrics
    FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
