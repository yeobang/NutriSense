-- =============================================================================
-- Migration: 20260504000500_recent_state_extend
-- Purpose  : Add `soreness` and `low_appetite` to recent_state_logs to match
--            the post-pivot recovery spec (`wearable-recovery-spec.md` -
--            "Recent state" section). The pre-pivot fields (fatigue,
--            poor_sleep, stress, stomach_discomfort) are kept for backward
--            compatibility; new fields default to false.
-- Author   : Claude Code
-- Date     : 2026-05-05
-- =============================================================================

ALTER TABLE public.recent_state_logs
    ADD COLUMN IF NOT EXISTS soreness BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.recent_state_logs
    ADD COLUMN IF NOT EXISTS low_appetite BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.recent_state_logs.soreness IS
    'Subjective muscle soreness reported by the user. Used as a peer signal '
    'alongside HRV / RHR / sleep in the recovery analyzer subjective_state_alignment check.';

COMMENT ON COLUMN public.recent_state_logs.low_appetite IS
    'Subjective low-appetite signal. Recovery analyzer treats this as part of '
    'the recent_state input (see wearable-recovery-spec.md).';
