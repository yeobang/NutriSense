-- =============================================================================
-- Migration: 20260421000100_profiles_pregnancy_allergies
-- Purpose  : Align profiles with the updated product direction by adding
--            pregnancy status and allergies for safety-oriented analysis.
-- =============================================================================

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS pregnancy_status TEXT
        CHECK (
            pregnancy_status IN (
                'not_applicable',
                'pregnant',
                'breastfeeding',
                'prefer_not_to_say'
            )
        )
        DEFAULT 'not_applicable';

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS allergies TEXT[] DEFAULT '{}';

COMMENT ON COLUMN public.profiles.pregnancy_status IS
    'User-disclosed pregnancy or breastfeeding context for caution detection.';

COMMENT ON COLUMN public.profiles.allergies IS
    'User-disclosed allergies for caution context. Informational only.';
