-- =============================================================================
-- Migration: 20260411000005_analysis_results
-- Purpose  : Create analysis_results table.
-- Author   : Team
-- Date     : 2026-04-11
--
-- Decisions recorded in:
--   docs/product/domain-model.md  — entity definition, summary_display shape
--   docs/product/engine-rules.md  — overall_status logic, reason_code vocabulary
--   docs/product/api-contracts.md — GET /v1/analysis/:id response shape
--
-- Who writes: /backend-api (service_role) only, immediately after
--             completing a successful analysis_run.
-- Who reads : authenticated users (own rows).
-- Immutability: ALL fields are immutable once the row is created.
--               A trigger enforces this.
-- =============================================================================


CREATE TABLE IF NOT EXISTS public.analysis_results (
    id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),

    -- 1:1 with analysis_runs. UNIQUE ensures only one result per run.
    analysis_run_id     UUID        NOT NULL UNIQUE
                            REFERENCES public.analysis_runs(id) ON DELETE CASCADE,

    -- Denormalized for fast RLS without joining through analysis_runs.
    user_id             UUID        NOT NULL
                            REFERENCES public.profiles(id) ON DELETE CASCADE,

    -- ---------------------------------------------------------------------------
    -- overall_status — computed by the engine, not by the mobile app.
    --
    -- Values:
    --   on_track         — no 'reduce' classifications; at least one 'keep'
    --                      or 'consider_adding'
    --   attention_needed — one or more 'reduce' classifications
    --   incomplete       — all entries are 'unclassified', or user has no
    --                      nutrient_entries to analyze
    --
    -- Priority: attention_needed > on_track > incomplete
    -- ---------------------------------------------------------------------------
    overall_status      TEXT        NOT NULL
                            CHECK (overall_status IN ('on_track', 'attention_needed', 'incomplete')),

    -- ---------------------------------------------------------------------------
    -- summary_counts — grouped counts by classification bucket.
    -- Shape: { "reduce": N, "keep": N, "consider_adding": N, "unclassified": N }
    -- All four keys are always present; values are non-negative integers.
    -- ---------------------------------------------------------------------------
    summary_counts      JSONB       NOT NULL,

    -- ---------------------------------------------------------------------------
    -- summary_display — UI-safe copy-key object.
    -- The mobile app uses headline_key and body_key to look up localized strings
    -- from a static locale file bundled with the app. body_params are substituted
    -- into the template. No raw health text is stored here.
    --
    -- Shape:
    -- {
    --   "headline_key": "analysis.summary.<status>",
    --   "body_key": "analysis.summary.items_to_review",
    --   "body_params": { "count": N }
    -- }
    --
    -- Valid headline_key values (maps to overall_status):
    --   "analysis.summary.on_track"
    --   "analysis.summary.attention_needed"
    --   "analysis.summary.incomplete"
    -- ---------------------------------------------------------------------------
    summary_display     JSONB       NOT NULL,

    -- ---------------------------------------------------------------------------
    -- classifications — per-nutrient detail array.
    --
    -- One item per nutrient_entry in the analysis_run.input_snapshot.
    -- Shape (array):
    -- [
    --   {
    --     "nutrient_entry_id": "<uuid>",
    --     "catalog_id": "<uuid | null>",
    --     "name": "Vitamin D3",
    --     "quantity": 1000.0,
    --     "unit": "IU",
    --     "classification": "keep | reduce | consider_adding | unclassified",
    --     "reason_code": "WITHIN_RANGE"
    --   },
    --   ...
    -- ]
    --
    -- Valid classification values: keep | reduce | consider_adding | unclassified
    --
    -- Valid reason_code values (rules_version "1.0.0"):
    --   WITHIN_RANGE          — quantity within reference intake range
    --   ABOVE_UPPER_LIMIT     — quantity exceeds tolerable upper limit (UL)
    --   BELOW_REFERENCE_INTAKE— quantity below recommended daily intake (RDA/RDI)
    --   DUPLICATE_NUTRIENT    — same/similar nutrient in multiple supplement_logs
    --   UNMATCHED_CATALOG     — ingredient not matched to catalog; cannot classify
    --   MISSING_QUANTITY      — quantity is null; cannot classify
    --
    -- reason_code values are stable within a rules_version. New codes may be added
    -- in future versions without a breaking schema change.
    -- ---------------------------------------------------------------------------
    classifications     JSONB       NOT NULL,

    -- ---------------------------------------------------------------------------
    -- OPEN: rules_version is on analysis_runs, not duplicated here.
    -- Access via JOIN: analysis_results → analysis_runs.rules_version.
    -- If denormalization is needed for performance, add rules_version column here
    -- in a future migration.
    -- ---------------------------------------------------------------------------

    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()

    -- No updated_at — this table is fully immutable after INSERT.
);

CREATE INDEX IF NOT EXISTS idx_analysis_results_analysis_run_id
    ON public.analysis_results (analysis_run_id);
CREATE INDEX IF NOT EXISTS idx_analysis_results_user_id
    ON public.analysis_results (user_id);
CREATE INDEX IF NOT EXISTS idx_analysis_results_user_created
    ON public.analysis_results (user_id, created_at DESC);

COMMENT ON TABLE public.analysis_results IS
    'Immutable output of one analysis_run. All fields are set at INSERT; no UPDATEs are permitted. '
    'Written by /backend-api (service_role) only.';
COMMENT ON COLUMN public.analysis_results.overall_status IS
    'Engine-computed status: on_track | attention_needed | incomplete. '
    'Mobile app must display this field directly; must not re-derive it from classifications.';
COMMENT ON COLUMN public.analysis_results.summary_counts IS
    'Grouped classification counts. Shape: {"reduce":N,"keep":N,"consider_adding":N,"unclassified":N}.';
COMMENT ON COLUMN public.analysis_results.summary_display IS
    'Copy-key object for mobile UI. headline_key and body_key map to static locale strings. '
    'No raw health text is stored here.';
COMMENT ON COLUMN public.analysis_results.classifications IS
    'Per-nutrient classification detail. See column comment for valid classification and reason_code values.';


-- ---------------------------------------------------------------------------
-- Immutable field trigger — all columns are immutable once inserted.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_analysis_results_update()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION
        'analysis_results rows are immutable. Create a new analysis_run for updated results. '
        'row_id=%', OLD.id;
END;
$$;

CREATE TRIGGER trg_analysis_results_immutable
    BEFORE UPDATE ON public.analysis_results
    FOR EACH ROW EXECUTE FUNCTION public.prevent_analysis_results_update();


-- ---------------------------------------------------------------------------
-- RLS for analysis_results
-- ---------------------------------------------------------------------------
ALTER TABLE public.analysis_results ENABLE ROW LEVEL SECURITY;

-- Authenticated users can read their own results.
CREATE POLICY "analysis_results_select_own"
    ON public.analysis_results FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

-- No INSERT / UPDATE / DELETE for authenticated users.
-- All writes go through /backend-api (service_role).


-- ---------------------------------------------------------------------------
-- After this migration:
-- 1. Run /backend-api tests to confirm the OCR normalize pipeline still passes.
-- 2. The analysis engine (POST /v1/analysis/run) can now be scaffolded against
--    these tables.
-- 3. The mobile app can mock GET /v1/analysis/:id using the response shape
--    defined in docs/product/api-contracts.md.
--
-- OPEN: localization table
-- summary_display headline_key and body_key are defined here as plain TEXT keys.
-- The mobile app resolves them against a static locale file bundled with the app.
-- A server-side localization table is not needed at MVP.
-- ---------------------------------------------------------------------------
