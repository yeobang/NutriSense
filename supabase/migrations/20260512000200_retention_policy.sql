-- =============================================================================
-- Migration: 20260512000200_retention_policy
-- Purpose  : Close B018 (maturity-backlog#3-health-history-retention). At
--            3-year operating scale we owe an explicit retention answer for
--            each user-owned table — both for storage cost and for PIPA /
--            GDPR data-minimisation expectations. Today no TTL job exists
--            anywhere; the `ocr_sessions` migration mentions a "90-day
--            retention placeholder" as a comment only.
--
-- Approach:
--   1. Create public.retention_policy as the SOURCE OF TRUTH for how long
--      each table's rows live. Editable by an operator without code change.
--   2. Create public.run_retention() — single SQL function that reads the
--      policy and deletes rows older than the configured ttl_days. Returns
--      a JSONB summary (table_name -> rows_deleted) so operators / cron can
--      log + alert.
--   3. Seed the policy rows below with the per-table defaults we discussed:
--        ocr_sessions             →  90 days  (raw user text — minimise)
--        ai_explanations          → 365 days  (model audit; reproducible)
--        ai_assistant_sessions    → 365 days  (parallel to ai_explanations)
--        api_idempotency_keys     →   7 days  (operational only)
--      wearable_daily_metrics / recovery_summaries / recent_state_logs are
--      DELIBERATELY EXCLUDED — they form the user's training-history value
--      and should be kept indefinitely (deletion only via account delete).
--   4. The function is created but NOT scheduled here. To activate on
--      Supabase: enable the pg_cron extension in Dashboard → Database →
--      Extensions, then run `SELECT cron.schedule(...)` per the doc.
--      We intentionally don't auto-schedule because pg_cron availability
--      varies by plan and we don't want the migration to fail on a project
--      where it isn't installed.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.retention_policy (
    table_name      TEXT        PRIMARY KEY,
    -- NULL ttl_days = "keep forever". Explicit NULL > absence so an operator
    -- can audit which tables are intentionally untouched.
    ttl_days        INT,
    -- Which column carries the row's age. Usually created_at; some tables
    -- prefer captured_at / as_of / recorded_at. The function quotes this in
    -- the dynamic DELETE so a typo here will error loudly at run time.
    age_column      TEXT        NOT NULL,
    rationale       TEXT,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (ttl_days IS NULL OR ttl_days > 0)
);

COMMENT ON TABLE public.retention_policy IS
    'Source of truth for per-table TTL. ttl_days=NULL means keep forever (only deleted via account-level cascade). '
    'Edit a row and the next run_retention() call honors the new value.';

-- ---------------------------------------------------------------------------
-- run_retention() — iterate policy, delete aged rows per table.
-- Returns: jsonb { "<table>": <rows_deleted>, ... }
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.run_retention()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    pol         RECORD;
    sql         TEXT;
    deleted     INT;
    result      JSONB := '{}'::JSONB;
BEGIN
    FOR pol IN
        SELECT table_name, ttl_days, age_column
        FROM public.retention_policy
        WHERE ttl_days IS NOT NULL
    LOOP
        -- format() with %I quotes identifier safely; %L quotes literal.
        -- We delete rows whose age_column < (now - ttl_days days).
        sql := format(
            'DELETE FROM public.%I WHERE %I < NOW() - (%L::INT * INTERVAL ''1 day'')',
            pol.table_name, pol.age_column, pol.ttl_days
        );
        EXECUTE sql;
        GET DIAGNOSTICS deleted = ROW_COUNT;
        result := result || jsonb_build_object(pol.table_name, deleted);
    END LOOP;
    RETURN result;
END;
$$;

COMMENT ON FUNCTION public.run_retention() IS
    'Iterates public.retention_policy, deleting rows older than ttl_days from each table. '
    'Returns a jsonb summary {table_name: rows_deleted}. Designed to run from pg_cron or '
    'an external scheduled worker. SECURITY DEFINER so the scheduler role need not own the tables.';

-- ---------------------------------------------------------------------------
-- Seed the policy. Each row carries a rationale so future operators can
-- audit the choice without reading the migration history.
-- ---------------------------------------------------------------------------
INSERT INTO public.retention_policy (table_name, ttl_days, age_column, rationale) VALUES
    (
        'ocr_sessions',
        90,
        'created_at',
        'Raw user-supplied label text + confidence diagnostics. Minimise per PIPA — 90 days covers OCR review window + analyst replay.'
    ),
    (
        'ai_explanations',
        365,
        'created_at',
        'Per-call audit of AI Condition Assistant output. Reproducible from inputs; 1 year is enough for legal-hold + retro audit.'
    ),
    (
        'ai_assistant_sessions',
        365,
        'created_at',
        'Mirrors ai_explanations retention so an audit pair never goes half-orphan.'
    ),
    (
        'api_idempotency_keys',
        7,
        'created_at',
        'Operational dedup window only. 7 days >> any legitimate retry window.'
    ),
    (
        'wearable_daily_metrics',
        NULL,
        'metric_date',
        'KEEP FOREVER. Training history is the product value for an athlete — 7+ years of trend matters. Deletion only via account delete cascade.'
    ),
    (
        'recovery_summaries',
        NULL,
        'as_of',
        'KEEP FOREVER. Analyzer outputs are the user''s own baseline reference and the audit trail of every recovery read. Cascade-deleted on account delete.'
    ),
    (
        'recent_state_logs',
        NULL,
        'metric_date',
        'KEEP FOREVER. Sparse subjective state captures — small footprint, high analytical value paired with wearable history.'
    )
ON CONFLICT (table_name) DO NOTHING;

-- ---------------------------------------------------------------------------
-- RLS — policy table is read-only to non-service roles. The function itself
-- runs SECURITY DEFINER so a cron role need not have DELETE permissions
-- on every table individually.
-- ---------------------------------------------------------------------------
ALTER TABLE public.retention_policy ENABLE ROW LEVEL SECURITY;

CREATE POLICY "retention_policy_read_authenticated"
    ON public.retention_policy
    FOR SELECT
    USING (auth.role() = 'authenticated' OR auth.role() = 'service_role');

-- No UPDATE / DELETE / INSERT policies — operators edit via service_role
-- (Studio SQL editor) or via a future admin route.
