-- =============================================================================
-- Migration: 20260413000200_analysis_results_timing_interactions_cost
-- Purpose  : Add interaction_warnings and cost_insights JSONB columns to
--            analysis_results, enabling the engine to persist timing,
--            interaction, and cost output alongside classifications.
-- Author   : Team
-- Date     : 2026-04-13
--
-- Context:
--   The analysis engine (v1.0.0 rules) now computes three additional outputs
--   beyond the per-nutrient classifications[]:
--
--     1. timing_key on each ClassificationItem — stored inside classifications[]
--        JSONB; no new column needed (additive JSON field).
--
--     2. interaction_warnings[] — pairwise nutrient interaction flags.
--        Shape per item:
--          { "warning_key": "interaction.<key>", "severity": "high|caution",
--            "nutrient_a": "...", "nutrient_b": "..." }
--
--     3. cost_insights[] — cost-saving opportunities from duplicate nutrients.
--        Shape per item:
--          { "insight_key": "cost.<key>",
--            "insight_params": { "nutrient_group": "...", "count": N },
--            "affected_nutrients": ["...", "..."] }
--
-- All values are i18n keys — no raw health copy is stored.
-- Existing rows default to empty arrays (no data migration required).
-- =============================================================================

ALTER TABLE public.analysis_results
    ADD COLUMN IF NOT EXISTS interaction_warnings JSONB NOT NULL DEFAULT '[]'::JSONB;

ALTER TABLE public.analysis_results
    ADD COLUMN IF NOT EXISTS cost_insights JSONB NOT NULL DEFAULT '[]'::JSONB;

COMMENT ON COLUMN public.analysis_results.interaction_warnings IS
    'Pairwise nutrient interaction flags. '
    'Each item: { warning_key, severity, nutrient_a, nutrient_b }. '
    'All strings are i18n keys — no raw health text.';

COMMENT ON COLUMN public.analysis_results.cost_insights IS
    'Cost-saving opportunities from duplicate or excess nutrients. '
    'Each item: { insight_key, insight_params, affected_nutrients }. '
    'insight_key maps to a mobile locale template.';
