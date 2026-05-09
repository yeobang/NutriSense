-- =============================================================================
-- Migration: 20260510000100_recovery_suggested_evidence_topics
-- Purpose  : Persist the deterministic recovery-engine → evidence-library
--            mapping output. The engine now emits suggested_evidence_topics
--            alongside caution_signals; the mobile app reads them to surface
--            relevant reviewed cards on the daily recovery card.
-- Author   : Claude Code
-- Date     : 2026-05-10
--
-- Context (see docs/product/portfolio-log.md entry "Recovery → Evidence
-- orchestration"):
--   - Previously the caution_code → evidence_topic mapping lived inside
--     ai_service.py and only fired when /v1/ai/explain was called with a
--     recovery_summary_id. This made the daily recovery card a dead-end:
--     mobile could read a status but couldn't surface "참고 근거" cards
--     without a second AI round-trip.
--   - The mapping is deterministic and bounded by the caution-signal
--     vocabulary, so the right home for it is the engine itself. Persisting
--     the result on recovery_summaries lets every consumer (mobile,
--     ai_service, web) read the same answer.
--
-- Safe / additive: nullable column with a default empty JSON array. Existing
-- recovery_summaries rows keep working — old rows return [] and the engine
-- will populate the field on the next analyze run.
-- =============================================================================

ALTER TABLE public.recovery_summaries
    ADD COLUMN IF NOT EXISTS suggested_evidence_topics JSONB
        NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.recovery_summaries.suggested_evidence_topics IS
    'Ordered list of evidence_cards.topic codes the engine suggests retrieving '
    'for this recovery_summary. Derived deterministically from caution_signals '
    'via the engine''s _EVIDENCE_TOPICS_BY_CODE map. Mobile reads this to '
    'render the "참고 근거" section without an extra AI round-trip.';
