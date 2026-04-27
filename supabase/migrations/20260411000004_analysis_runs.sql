-- =============================================================================
-- Migration: 20260411000004_analysis_runs
-- Purpose  : Create analysis_runs table.
-- Author   : Team
-- Date     : 2026-04-11
--
-- Decisions recorded in:
--   docs/product/domain-model.md  — entity definition and reproducibility rule
--   docs/product/engine-rules.md  — rules_version source (static file, not DB)
--   docs/product/api-contracts.md — POST /v1/analysis/run, GET /v1/analysis/:id
--
-- Who writes: /backend-api (service_role) only.
-- Who reads : authenticated users (own rows).
-- =============================================================================


CREATE TABLE IF NOT EXISTS public.analysis_runs (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Denormalized for RLS; authoritative user identity.
    user_id         UUID        NOT NULL
                        REFERENCES public.profiles(id) ON DELETE CASCADE,

    -- ---------------------------------------------------------------------------
    -- Immutable input snapshot — set once at run creation, never updated.
    --
    -- Contains a JSONB copy of the supplement_logs + nutrient_entries rows used
    -- as input at the moment the run was triggered. This guarantees reproducibility:
    -- even if the user later edits their supplement list, the run's input is frozen.
    --
    -- Shape (array of supplement_log objects, each with nested nutrient_entries):
    -- [
    --   {
    --     "supplement_log_id": "<uuid>",
    --     "name": "Brand X Multivitamin",
    --     "nutrient_entries": [
    --       { "nutrient_entry_id": "<uuid>", "name": "Vitamin C", "quantity": 500, "unit": "mg", "catalog_id": "<uuid|null>" },
    --       ...
    --     ]
    --   },
    --   ...
    -- ]
    -- ---------------------------------------------------------------------------
    input_snapshot  JSONB       NOT NULL,

    -- Version string of the rules file loaded at run time.
    -- Format: "<major>.<minor>.<patch>" (e.g., "1.0.0").
    -- Matches the filename stem under backend-api/app/analysis/rules/.
    -- Set by the engine at run creation; never changed.
    rules_version   TEXT        NOT NULL,

    -- FSM: pending → completed | failed
    -- pending   = engine has not yet processed this run
    -- completed = analysis_result row exists; result is final
    -- failed    = engine error; run may be retried (creates a new run)
    status          TEXT        NOT NULL
                        CHECK (status IN ('pending', 'completed', 'failed'))
                        DEFAULT 'pending',

    -- Set only on failure. Do not log user health data in this field.
    -- Use generic error messages safe for logging.
    error_message   TEXT,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Set by the engine when status transitions to 'completed' or 'failed'.
    completed_at    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_analysis_runs_user_id
    ON public.analysis_runs (user_id);
CREATE INDEX IF NOT EXISTS idx_analysis_runs_status
    ON public.analysis_runs (status);
CREATE INDEX IF NOT EXISTS idx_analysis_runs_user_created
    ON public.analysis_runs (user_id, created_at DESC);

COMMENT ON TABLE public.analysis_runs IS
    'One row per analysis request. Written exclusively by /backend-api (service_role). '
    'input_snapshot and rules_version are immutable — they guarantee reproducibility.';
COMMENT ON COLUMN public.analysis_runs.input_snapshot IS
    'Frozen copy of supplement_logs + nutrient_entries at run time. Never update this field.';
COMMENT ON COLUMN public.analysis_runs.rules_version IS
    'Identifies which rules file was used. Matches backend-api/app/analysis/rules/<version>.json.';
COMMENT ON COLUMN public.analysis_runs.status IS
    'FSM: pending → completed | failed. Only service_role transitions this field.';


-- ---------------------------------------------------------------------------
-- Immutable field trigger for analysis_runs
-- input_snapshot and rules_version must never change after INSERT.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_analysis_runs_immutable_update()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.input_snapshot IS DISTINCT FROM NEW.input_snapshot THEN
        RAISE EXCEPTION 'analysis_runs.input_snapshot is immutable';
    END IF;
    IF OLD.rules_version IS DISTINCT FROM NEW.rules_version THEN
        RAISE EXCEPTION 'analysis_runs.rules_version is immutable';
    END IF;
    IF OLD.user_id IS DISTINCT FROM NEW.user_id THEN
        RAISE EXCEPTION 'analysis_runs.user_id is immutable';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_analysis_runs_immutable
    BEFORE UPDATE ON public.analysis_runs
    FOR EACH ROW EXECUTE FUNCTION public.prevent_analysis_runs_immutable_update();


-- ---------------------------------------------------------------------------
-- RLS for analysis_runs
-- Authenticated users can read their own runs.
-- All writes (INSERT, UPDATE) go through /backend-api (service_role).
-- ---------------------------------------------------------------------------
ALTER TABLE public.analysis_runs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "analysis_runs_select_own"
    ON public.analysis_runs FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

-- No INSERT / UPDATE / DELETE for authenticated users.
-- Service_role handles all state transitions.


-- ---------------------------------------------------------------------------
-- OPEN: analysis_run trigger
-- Pending product decision: should a new analysis_run be created automatically
-- when supplement_logs change, or only on explicit user action?
-- Until decided, only explicit trigger (POST /v1/analysis/run) is supported.
--
-- OPEN: re-analysis on rules_version upgrade
-- When ANALYSIS_RULES_VERSION changes, existing supplement data is NOT
-- automatically re-analyzed. Users must explicitly trigger a new run.
-- This is by design (reproducibility and cost control).
-- ---------------------------------------------------------------------------
