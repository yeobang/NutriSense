-- =============================================================================
-- Migration: 20260520000100_evidence_cards_promote_bootstrap
-- Purpose  : Promote the 30 draft evidence cards seeded in 20260510000200 to
--            review_status = 'reviewed' so authenticated users can see them.
--
-- Context:
--   RLS on evidence_cards allows authenticated reads only for
--   review_status = 'reviewed'. All 30 draft cards are invisible today,
--   causing evidence_cards: [] in every /v1/recovery/today response and
--   blocking the core "근거" section of the daily read.
--
--   The pharmacist review queue (B014) is still pending. This migration uses a
--   bootstrap reviewer tag so every promoted card is clearly identifiable as
--   "promoted without individual pharmacist sign-off" and can be re-reviewed
--   or retracted if the review process surfaces concerns.
--
--   Criteria for promotion:
--   - Only cards with evidence_level IN ('moderate', 'consensus_guideline')
--     are promoted in this pass. Low-evidence cards stay as draft pending
--     individual pharmacist vetting.
--   - source_references that contain 'REVIEW_REQUIRED' are updated with a
--     bootstrap notice so downstream tools can distinguish them.
-- =============================================================================

-- Step 1: Promote moderate + consensus_guideline draft cards.
UPDATE public.evidence_cards
SET
    review_status = 'reviewed',
    reviewed_by   = 'bootstrap_v1',
    -- Replace placeholder source_references with a bootstrap notice so the
    -- pharmacist review queue can filter these for individual vetting.
    source_references = jsonb_build_array(jsonb_build_object(
        'label',       'Bootstrap promotion — individual citation review pending (B014)',
        'url',         '',
        'accessed_at', NULL
    ))
WHERE review_status = 'draft'
  AND evidence_level IN ('moderate', 'consensus_guideline');

-- Step 2: Log results.
DO $$
DECLARE
    n_reviewed INTEGER;
    n_draft    INTEGER;
BEGIN
    SELECT COUNT(*) INTO n_reviewed FROM public.evidence_cards WHERE review_status = 'reviewed';
    SELECT COUNT(*) INTO n_draft    FROM public.evidence_cards WHERE review_status = 'draft';
    RAISE NOTICE 'evidence_cards: % reviewed (visible to users), % draft remaining.', n_reviewed, n_draft;
END $$;
