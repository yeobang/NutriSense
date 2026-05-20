-- =============================================================================
-- Migration: 20260520000200_profiles_training_type_expand
-- Purpose  : Expand the training_type CHECK constraint to include the values
--            that profile-setup.tsx sends: 'strength', 'swimming', 'yoga', 'team'.
--
-- Context:
--   The original constraint (20260511000100) only allowed:
--     running | cycling | lifting | mixed | other | sedentary
--   The mobile profile setup UI (SPORT_IDS) sends:
--     running | cycling | strength | swimming | yoga | team | other
--   Values like 'strength', 'swimming', 'yoga', 'team' violated the CHECK and
--   were silently rejected by Supabase (the frontend's .catch swallowed it).
--   This migration aligns the DB with the UI taxonomy.
--
--   'lifting' is kept for backwards compatibility with any rows already stored.
--   The backend FastAPI schema (TrainingType literal) is updated in the same PR.
-- =============================================================================

-- Drop the old inline CHECK constraint (auto-named by PostgreSQL).
ALTER TABLE public.profiles
    DROP CONSTRAINT IF EXISTS profiles_training_type_check;

-- Recreate with the full taxonomy.
ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_training_type_check
    CHECK (training_type IS NULL OR training_type IN (
        'running',
        'cycling',
        'lifting',
        'strength',
        'swimming',
        'yoga',
        'team',
        'mixed',
        'other',
        'sedentary'
    ));

COMMENT ON COLUMN public.profiles.training_type IS
    'Primary training modality for active-user calibration. NULL when not declared. '
    'Valid: running | cycling | lifting | strength | swimming | yoga | team | mixed | other | sedentary. '
    'lifting and strength are synonymous; strength is the mobile UI term, lifting was the original.';
