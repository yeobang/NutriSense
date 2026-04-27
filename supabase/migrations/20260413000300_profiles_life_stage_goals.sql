-- =============================================================================
-- Migration: 20260413000300_profiles_life_stage_goals
-- Purpose  : Extend profiles table with life-stage context, goals, timezone,
--            and preferred language — inputs for per-profile analysis context.
-- Author   : Team
-- Date     : 2026-04-13
--
-- Why life_stage matters for analysis:
--   The engine's rules/1.0.0.json uses general adult RDA/UL values.
--   Life-stage context (pregnancy, senior, teen) is the primary driver of
--   threshold adjustments in future rules versions. Storing it now ensures
--   we can associate it with analysis_runs retrospectively.
--
--   PER-PROFILE THRESHOLD ADJUSTMENT IS DEFERRED — the engine uses general
--   adult values in rules/1.0.0.json. Threshold adjustments by life_stage
--   require safety review before inclusion. See docs/product/engine-rules.md.
--
-- life_stage controlled vocabulary:
--   child        — under 12 (primarily for household/family future support)
--   teen         — 12–18
--   adult        — 19–64 (default; covers the general adult RDA values in 1.0.0.json)
--   pregnant     — pregnancy (iron, folate, calcium needs differ significantly)
--   postpartum   — breastfeeding (iodine, DHA needs elevated)
--   senior       — 65+ (vitamin D, B12, calcium needs differ from general adult)
--
-- goals controlled vocabulary (stored as text[] for flexibility):
--   bone_health, energy, immune_support, sleep, cardiovascular, weight_management,
--   muscle_recovery, cognitive_function, skin_health, general_wellness
-- =============================================================================

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS life_stage TEXT
        CHECK (life_stage IN ('child', 'teen', 'adult', 'pregnant', 'postpartum', 'senior'))
        DEFAULT 'adult';

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS goals TEXT[] DEFAULT '{}';

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS timezone TEXT DEFAULT 'UTC';

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS preferred_language TEXT
        CHECK (preferred_language IN ('en', 'ko'))
        DEFAULT 'en';

COMMENT ON COLUMN public.profiles.life_stage IS
    'Life-stage context for analysis. Drives threshold adjustments in future rules versions. '
    'Valid: child | teen | adult | pregnant | postpartum | senior. Default: adult.';
COMMENT ON COLUMN public.profiles.goals IS
    'User-selected health goals (array). Examples: bone_health, energy, immune_support. '
    'Used for report framing, not threshold computation.';
COMMENT ON COLUMN public.profiles.timezone IS
    'IANA timezone string (e.g. Asia/Seoul). Used for timing recommendation display. Default: UTC.';
COMMENT ON COLUMN public.profiles.preferred_language IS
    'UI language preference: en | ko. Stored here so the backend can include it in report exports.';


-- ---------------------------------------------------------------------------
-- Index: life_stage is queried in analysis context aggregation
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_profiles_life_stage
    ON public.profiles (life_stage)
    WHERE life_stage IS NOT NULL;
