-- =============================================================================
-- Migration: 20260413000100_analysis_results_reason_code
-- Purpose  : Add top-level reason_code to analysis_results for run-level
--            non-analysis outcomes (e.g. all products excluded by type gate).
-- Author   : Team
-- Date     : 2026-04-13
--
-- Context:
--   When all supplement_logs are excluded by the product-type gate (medicine,
--   food), the analysis engine does not run. The result row still needs a
--   machine-readable explanation that the mobile app can map to localized copy.
--   This is distinct from classifications[].reason_code which is per-nutrient.
--
-- Valid values:
--   NULL                     — engine ran normally; see classifications[] for details
--   'UNSUPPORTED_PRODUCT_TYPE' — all logs excluded by product-type gate
-- =============================================================================

ALTER TABLE public.analysis_results
    ADD COLUMN IF NOT EXISTS reason_code TEXT
        CHECK (reason_code IS NULL OR reason_code IN ('UNSUPPORTED_PRODUCT_TYPE'));

COMMENT ON COLUMN public.analysis_results.reason_code IS
    'Run-level outcome code. NULL when the engine ran normally. '
    '''UNSUPPORTED_PRODUCT_TYPE'' when all supplement_logs were excluded by the product-type gate. '
    'Per-nutrient codes are in classifications[].reason_code.';
