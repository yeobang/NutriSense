-- =============================================================================
-- Migration: 20260411000001_initial_schema
-- Purpose  : Create core tables for NutriSense MVP.
-- Tables   : profiles, supplements_catalog, supplement_logs, ocr_sessions
-- Author   : Team
-- Date     : 2026-04-11
--
-- RLS policies are in the next migration (20260411000002_rls_policies).
-- Run migrations in order; do not run this file more than once.
-- =============================================================================


-- ---------------------------------------------------------------------------
-- PROFILES
-- One row per authenticated user; linked to auth.users.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
    id                  UUID        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name           TEXT,
    date_of_birth       DATE,
    -- Controlled vocabulary; extend as needed.
    gender              TEXT        CHECK (gender IN ('male', 'female', 'other', 'prefer_not_to_say')),
    -- Free-form health conditions the user has disclosed (e.g. ['hypothyroidism', 'diabetes']).
    -- Stored as text[] for simplicity at MVP; move to a separate table if queried frequently.
    conditions          TEXT[]      DEFAULT '{}',
    -- Current medications the user has disclosed (supplement interaction context).
    medications         TEXT[]      DEFAULT '{}',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.profiles IS
    'User health profile linked to auth.users. Contains non-auth context (conditions, medications).';
COMMENT ON COLUMN public.profiles.conditions IS
    'User-disclosed health conditions for analysis context. NOT a medical record. Array of free-text strings.';
COMMENT ON COLUMN public.profiles.medications IS
    'User-disclosed medications for interaction context. NOT authoritative. For reference only.';


-- ---------------------------------------------------------------------------
-- SUPPLEMENTS CATALOG
-- Global, service-managed reference data. Users read; service_role writes.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.supplements_catalog (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    name        TEXT        NOT NULL,
    -- Alternate names used for fuzzy matching in the normalization pipeline.
    aliases     TEXT[]      DEFAULT '{}',
    -- Category: vitamin | mineral | herb | amino_acid | fatty_acid | probiotic | other
    category    TEXT,
    -- Canonical unit for this supplement: mg | mcg | IU | g
    unit        TEXT,
    -- Optional: URL to a reference source (NIH, EFSA) for this supplement's data.
    reference_url TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_supplements_catalog_name
    ON public.supplements_catalog (name);

COMMENT ON TABLE public.supplements_catalog IS
    'Global supplement/ingredient reference catalog. Managed by service_role; read-only for users.';
COMMENT ON COLUMN public.supplements_catalog.aliases IS
    'Alternate names used by the OCR normalization fuzzy-match pipeline.';


-- ---------------------------------------------------------------------------
-- SUPPLEMENT LOGS
-- User-confirmed supplement intake. One row per supplement per user.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.supplement_logs (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    -- catalog_id may be NULL if the user added a supplement not in the catalog.
    catalog_id  UUID        REFERENCES public.supplements_catalog(id) ON DELETE SET NULL,
    -- User-confirmed name (may differ from catalog if the user edited it).
    name        TEXT        NOT NULL,
    quantity    NUMERIC(10, 3),
    -- Canonical unit matching supplements_catalog.unit when catalog_id is set.
    unit        TEXT,
    -- e.g. 'daily', 'twice_daily', 'weekly', 'as_needed'
    frequency   TEXT,
    notes       TEXT,
    -- 'ocr' when added via label scan; 'manual' when typed by the user.
    source      TEXT        NOT NULL CHECK (source IN ('ocr', 'manual')) DEFAULT 'manual',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_supplement_logs_user_id
    ON public.supplement_logs (user_id);
CREATE INDEX IF NOT EXISTS idx_supplement_logs_catalog_id
    ON public.supplement_logs (catalog_id);

COMMENT ON TABLE public.supplement_logs IS
    'User-confirmed supplement intake records. Created after OCR review or manual entry.';
COMMENT ON COLUMN public.supplement_logs.source IS
    'ocr = added via label scan flow; manual = typed by user. Useful for analytics.';


-- ---------------------------------------------------------------------------
-- OCR SESSIONS
-- Transient rows tracking one label-scan attempt. Archived or deleted after
-- the user confirms, dismisses, or retakes the photo.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ocr_sessions (
    id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    -- Supabase Storage path (not full URL); reconstruct signed URL server-side.
    image_storage_path  TEXT        NOT NULL,
    -- Full raw text returned by Google Cloud Vision API (for audit and retake context).
    raw_text            TEXT,
    -- Structured normalization result from /backend-api/ocr/normalize.
    -- Shape: { overall_confidence, confidence_level, ingredients: [...] }
    normalized_result   JSONB,
    -- Mean symbol confidence from Vision API (0.000–1.000).
    overall_confidence  NUMERIC(4, 3) CHECK (overall_confidence BETWEEN 0 AND 1),
    -- pending  = awaiting user review
    -- reviewed = user confirmed (supplement_log rows created)
    -- dismissed = user chose not to save (retake or cancel)
    status              TEXT        NOT NULL
                            CHECK (status IN ('pending', 'reviewed', 'dismissed'))
                            DEFAULT 'pending',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Set when the user confirms or dismisses.
    reviewed_at         TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_ocr_sessions_user_id
    ON public.ocr_sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_ocr_sessions_status
    ON public.ocr_sessions (status);

COMMENT ON TABLE public.ocr_sessions IS
    'Transient OCR scan sessions. Raw text and normalized results stored here until user confirms or dismisses.';
COMMENT ON COLUMN public.ocr_sessions.image_storage_path IS
    'Supabase Storage object path (not a signed URL). Generate signed URLs server-side on demand.';
COMMENT ON COLUMN public.ocr_sessions.normalized_result IS
    'JSONB blob from /backend-api POST /ocr/normalize. Schema mirrors OCRNormalizeResponse.';
COMMENT ON COLUMN public.ocr_sessions.overall_confidence IS
    'Mean Vision API symbol confidence. Used to drive the mobile review UI confidence badge.';


-- ---------------------------------------------------------------------------
-- updated_at trigger helper
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_supplement_logs_updated_at
    BEFORE UPDATE ON public.supplement_logs
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
