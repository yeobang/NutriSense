-- =============================================================================
-- Migration: 20260429000100_profiles_reference_source
-- Purpose  : Add reference_source column so each user can pick which national
--            dietary reference table the analysis engine uses for their RDA / UL
--            thresholds.
--
-- Values:
--   'kdca'  — Korean Dietary Reference Intakes (KDRI 2020, 한국)
--   'nih'   — US NIH Office of Dietary Supplements / IOM DRI (미국)
--   'cns'   — Chinese Nutrition Society DRIs 2023 (中国营养学会, 중국)
--   'mhlw'  — Japanese Dietary Reference Intakes 2025 (厚生労働省, 일본)
--
-- Default: 'kdca' (primary launch market is Korea).
--
-- The analysis engine resolves rules JSON by `${rules_version}-${reference_source}.json`.
-- =============================================================================

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS reference_source TEXT NOT NULL DEFAULT 'kdca'
        CHECK (reference_source IN ('kdca', 'nih', 'cns', 'mhlw'));

COMMENT ON COLUMN public.profiles.reference_source IS
    'Which national dietary reference table this user wants the analysis engine to use. '
    'kdca=Korea, nih=USA, cns=China, mhlw=Japan. Default kdca.';
