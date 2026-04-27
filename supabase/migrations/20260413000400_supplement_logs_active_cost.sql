-- =============================================================================
-- Migration: 20260413000400_supplement_logs_active_cost
-- Purpose  : Add soft-delete (active flag) and optional cost tracking to
--            supplement_logs.
-- Author   : Team
-- Date     : 2026-04-13
--
-- Why active flag:
--   Users stop taking supplements. Analysis must only include supplements the
--   user is currently taking. Hard-delete loses history; soft-delete preserves
--   the full stack record for long-term analytics.
--
--   The analysis engine filters to active=TRUE rows only.
--   RLS SELECT policy already exists; mobile queries should add WHERE active=TRUE.
--
-- Why cost fields:
--   Cost optimization is a core NUTRISENSE output (see product-vision.md).
--   Storing price_per_serving and servings_remaining enables:
--     1. Monthly cost calculation per supplement
--     2. Quantified savings from removing duplicates (e.g. "Save $12/month")
--   Both fields are optional — cost features degrade gracefully when absent.
--
--   price_per_serving: cost in the user's local currency per day's serving,
--     as a decimal string to avoid floating-point precision issues.
--   currency_code: ISO 4217 (e.g. 'USD', 'KRW'). Stored for display only.
-- =============================================================================

ALTER TABLE public.supplement_logs
    ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE public.supplement_logs
    ADD COLUMN IF NOT EXISTS price_per_serving NUMERIC(10, 4);

ALTER TABLE public.supplement_logs
    ADD COLUMN IF NOT EXISTS currency_code TEXT
        CHECK (char_length(currency_code) = 3)
        DEFAULT 'USD';

ALTER TABLE public.supplement_logs
    ADD COLUMN IF NOT EXISTS deactivated_at TIMESTAMPTZ;

COMMENT ON COLUMN public.supplement_logs.active IS
    'FALSE = user has stopped taking this supplement. Soft-delete. '
    'Analysis engine only processes rows where active = TRUE.';
COMMENT ON COLUMN public.supplement_logs.price_per_serving IS
    'Optional: cost per day''s serving in the user''s currency. '
    'Used for monthly cost and duplicate-savings calculations.';
COMMENT ON COLUMN public.supplement_logs.currency_code IS
    'ISO 4217 currency code (default USD). Stored for cost display only.';
COMMENT ON COLUMN public.supplement_logs.deactivated_at IS
    'Set when active transitions to FALSE. Null for currently active supplements.';


-- ---------------------------------------------------------------------------
-- Index: analysis engine queries WHERE active = TRUE frequently
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_supplement_logs_user_active
    ON public.supplement_logs (user_id, active)
    WHERE active = TRUE;


-- ---------------------------------------------------------------------------
-- Enforce deactivated_at consistency via trigger.
-- When active changes FALSE → TRUE, clear deactivated_at.
-- When active changes TRUE → FALSE, set deactivated_at if not already set.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_supplement_log_deactivated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.active = FALSE AND OLD.active = TRUE THEN
        NEW.deactivated_at = COALESCE(NEW.deactivated_at, NOW());
    END IF;
    IF NEW.active = TRUE AND OLD.active = FALSE THEN
        NEW.deactivated_at = NULL;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_supplement_logs_deactivated_at
    BEFORE UPDATE ON public.supplement_logs
    FOR EACH ROW EXECUTE FUNCTION public.set_supplement_log_deactivated_at();
