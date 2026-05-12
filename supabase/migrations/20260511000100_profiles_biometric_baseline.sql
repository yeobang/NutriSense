-- =============================================================================
-- Migration: 20260511000100_profiles_biometric_baseline
-- Purpose  : Close B017 (maturity-backlog#1). Today profile-setup.tsx asks for
--            height and weight in component state, but neither value is
--            persisted — the columns simply don't exist. This blocks correct
--            BMI-aware analysis, training-load normalisation, and any future
--            recommendation that depends on body context.
--
--            This migration also lands the active-user calibration columns
--            (training_type / training_frequency_per_week / training_intensity)
--            so the analyzer can later modulate "rest more" tone for users
--            whose normal week IS a lot of training.
--
-- Columns added (all NULLable — existing rows are valid without them):
--   height_cm                       NUMERIC(5,2)   — 50.0 ~ 250.0
--   weight_kg                       NUMERIC(5,2)   — 20.0 ~ 250.0
--   training_type                   TEXT           — running / cycling / lifting
--                                                   / mixed / other / sedentary
--   training_frequency_per_week     INT            — 0 ~ 14
--   training_intensity_preference   TEXT           — light / moderate / hard /
--                                                   competitive
--
-- All five are user-self-reported and revisable. CHECK constraints stay loose
-- so future taxonomy growth doesn't require destructive ALTERs.
-- =============================================================================

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS height_cm NUMERIC(5,2)
        CHECK (height_cm IS NULL OR (height_cm >= 50 AND height_cm <= 250));

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS weight_kg NUMERIC(5,2)
        CHECK (weight_kg IS NULL OR (weight_kg >= 20 AND weight_kg <= 250));

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS training_type TEXT
        CHECK (training_type IS NULL OR training_type IN (
            'running', 'cycling', 'lifting', 'mixed', 'other', 'sedentary'
        ));

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS training_frequency_per_week INT
        CHECK (training_frequency_per_week IS NULL OR (
            training_frequency_per_week >= 0 AND training_frequency_per_week <= 14
        ));

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS training_intensity_preference TEXT
        CHECK (training_intensity_preference IS NULL OR training_intensity_preference IN (
            'light', 'moderate', 'hard', 'competitive'
        ));

COMMENT ON COLUMN public.profiles.height_cm IS
    'User-reported height in centimetres. NULL for users who skipped the field. Range 50-250.';
COMMENT ON COLUMN public.profiles.weight_kg IS
    'User-reported weight in kilograms. NULL when skipped. Range 20-250. Revisable.';
COMMENT ON COLUMN public.profiles.training_type IS
    'Primary training modality for active-user calibration. NULL when not declared. '
    'sedentary is an explicit choice; analyzer treats it differently from NULL.';
COMMENT ON COLUMN public.profiles.training_frequency_per_week IS
    'Self-reported training sessions per week (0-14). Used by the recovery '
    'analyzer to interpret training_load_7d in the user''s OWN context, not the '
    'Apple Health sedentary default.';
COMMENT ON COLUMN public.profiles.training_intensity_preference IS
    'How hard the user typically pushes. Drives the analyzer''s "this is normal '
    'for you" anchor when caution signals fire on a high-intensity week.';
