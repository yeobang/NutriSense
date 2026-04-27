-- =============================================================================
-- Migration: 20260427000100_ingredient_aliases
-- Purpose  : Multilingual alias lookup table for the OCR normalization pipeline.
--            Maps foreign-language ingredient names to canonical_ingredient_id.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.ingredient_aliases (
    id                      UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    canonical_ingredient_id UUID        NOT NULL REFERENCES public.supplements_catalog(id) ON DELETE CASCADE,
    language_code           TEXT        NOT NULL CHECK (language_code IN ('ko', 'en', 'ja', 'zh')),
    alias_text              TEXT        NOT NULL,
    source                  TEXT        NOT NULL DEFAULT 'curated'
                                        CHECK (source IN ('curated', 'user_correction', 'ocr_derived')),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (canonical_ingredient_id, language_code, alias_text)
);

COMMENT ON TABLE public.ingredient_aliases IS
    'Multilingual alias table: maps ko/en/ja/zh alias strings to canonical supplement IDs. '
    'Lookups are case-insensitive. User corrections enter review before being promoted to curated.';

COMMENT ON COLUMN public.ingredient_aliases.alias_text IS
    'Alias string in the given language. Store normalised (lowercased, whitespace-trimmed).';

-- Case-insensitive lookup index — used by the normalization pipeline on every OCR call.
CREATE INDEX IF NOT EXISTS idx_ingredient_aliases_lookup
    ON public.ingredient_aliases (language_code, lower(alias_text));

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
ALTER TABLE public.ingredient_aliases ENABLE ROW LEVEL SECURITY;

-- All authenticated users may read the alias table (needed for client-side display).
CREATE POLICY "ingredient_aliases_select_authenticated"
    ON public.ingredient_aliases
    FOR SELECT
    TO authenticated
    USING (true);

-- Only service_role may insert/update/delete (never the anon or authenticated client key).
-- No INSERT/UPDATE/DELETE policy for authenticated — service_role bypasses RLS.
