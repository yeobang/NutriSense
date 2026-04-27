-- =============================================================================
-- Migration: 20260411000003_nutrient_entries
-- Purpose  : Create nutrient_entries table; add ocr_session_id to
--            supplement_logs; add immutable-field enforcement triggers
--            for ocr_sessions and supplement_logs.
-- Author   : Team
-- Date     : 2026-04-11
--
-- Decisions recorded in:
--   docs/product/domain-model.md   — entity definitions and ownership
--   docs/product/api-contracts.md  — POST /v1/supplements/log
-- =============================================================================


-- ---------------------------------------------------------------------------
-- ALTER supplement_logs: add ocr_session_id for end-to-end traceability
--
-- This links a confirmed supplement record back to the OCR session that
-- produced it. NULL for supplements added via manual entry.
-- Immutable once set — the trigger below enforces this.
-- ---------------------------------------------------------------------------
ALTER TABLE public.supplement_logs
    ADD COLUMN IF NOT EXISTS ocr_session_id UUID
        REFERENCES public.ocr_sessions(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.supplement_logs.ocr_session_id IS
    'FK → ocr_sessions.id. Set at creation for OCR-sourced supplements; NULL for manual entries. Immutable.';

CREATE INDEX IF NOT EXISTS idx_supplement_logs_ocr_session_id
    ON public.supplement_logs (ocr_session_id)
    WHERE ocr_session_id IS NOT NULL;


-- ---------------------------------------------------------------------------
-- NUTRIENT ENTRIES
-- One row per ingredient within a supplement product.
-- Created by /backend-api (service_role) when the user confirms an OCR scan
-- or completes manual entry with individual ingredient detail.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.nutrient_entries (
    id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    supplement_log_id   UUID        NOT NULL
                            REFERENCES public.supplement_logs(id) ON DELETE CASCADE,

    -- Optional catalog match. NULL if the OCR pipeline could not match this
    -- ingredient above the confidence threshold.
    catalog_id          UUID        REFERENCES public.supplements_catalog(id) ON DELETE SET NULL,

    -- User-confirmed ingredient name. May differ from catalog.name if the user
    -- edited it on the review screen.
    name                TEXT        NOT NULL,

    -- User-confirmed quantity after review. NULL only if the user explicitly
    -- left it blank (unknown quantity). Never silently default to zero.
    quantity            NUMERIC(10, 3),

    -- Canonical unit: mg | mcg | IU | g
    -- Must match supplements_catalog.unit when catalog_id is set.
    unit                TEXT        CHECK (unit IN ('mg', 'mcg', 'IU', 'g')),

    -- ---------------------------------------------------------------------------
    -- Immutable audit fields — set once by the normalization pipeline.
    -- Enforcement: trigger below rejects any UPDATE to these columns.
    -- ---------------------------------------------------------------------------

    -- Raw OCR text for this line before any normalization (e.g. "Vitamin C 500 mg").
    -- Preserved so that the original scan is always recoverable even if the user
    -- edits name / quantity / unit.
    source_text         TEXT,

    -- Fuzzy-match confidence for the catalog lookup at time of OCR (0.000–1.000).
    -- Records the pipeline's confidence, not the user's confidence after editing.
    match_confidence    NUMERIC(4, 3) CHECK (match_confidence BETWEEN 0 AND 1),

    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_nutrient_entries_supplement_log_id
    ON public.nutrient_entries (supplement_log_id);
CREATE INDEX IF NOT EXISTS idx_nutrient_entries_catalog_id
    ON public.nutrient_entries (catalog_id)
    WHERE catalog_id IS NOT NULL;

COMMENT ON TABLE public.nutrient_entries IS
    'Individual ingredients within a supplement product. Written by /backend-api (service_role) on confirmation. '
    'This is the level at which the analysis engine operates.';
COMMENT ON COLUMN public.nutrient_entries.source_text IS
    'Verbatim OCR line before normalization. Immutable audit field.';
COMMENT ON COLUMN public.nutrient_entries.match_confidence IS
    'Catalog fuzzy-match confidence at OCR time (0–1). Immutable audit field.';
COMMENT ON COLUMN public.nutrient_entries.quantity IS
    'User-confirmed quantity. NULL means unknown — never substitute zero.';


-- updated_at trigger for nutrient_entries
CREATE TRIGGER trg_nutrient_entries_updated_at
    BEFORE UPDATE ON public.nutrient_entries
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


-- ---------------------------------------------------------------------------
-- RLS for nutrient_entries
-- Default-deny. Authenticated users access only their own rows
-- (via the supplement_log → user_id join).
-- /backend-api writes via service_role (bypasses RLS by default).
-- ---------------------------------------------------------------------------
ALTER TABLE public.nutrient_entries ENABLE ROW LEVEL SECURITY;

-- Users can read their own nutrient entries by joining through supplement_logs.
CREATE POLICY "nutrient_entries_select_own"
    ON public.nutrient_entries FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.supplement_logs sl
            WHERE sl.id = supplement_log_id
              AND sl.user_id = auth.uid()
        )
    );

-- No INSERT / UPDATE / DELETE for authenticated users.
-- All writes go through /backend-api (service_role) via POST /v1/supplements/log.
-- This ensures match_confidence and source_text are always set correctly by the
-- normalization pipeline, not by the client.


-- ---------------------------------------------------------------------------
-- IMMUTABLE FIELD TRIGGERS
--
-- These triggers fire for ALL roles, including service_role (which bypasses RLS).
-- They are the authoritative enforcement for the immutability rules documented
-- in docs/product/domain-model.md.
-- ---------------------------------------------------------------------------

-- Trigger function: raise exception if any of the listed columns are changed.
CREATE OR REPLACE FUNCTION public.prevent_immutable_update()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    v_table  TEXT := TG_TABLE_NAME;
    v_column TEXT;
BEGIN
    -- ocr_sessions: protect audit fields written by /backend-api after normalization.
    IF v_table = 'ocr_sessions' THEN
        IF OLD.image_storage_path IS DISTINCT FROM NEW.image_storage_path THEN
            RAISE EXCEPTION 'ocr_sessions.image_storage_path is immutable';
        END IF;
        IF OLD.raw_text IS NOT NULL AND OLD.raw_text IS DISTINCT FROM NEW.raw_text THEN
            RAISE EXCEPTION 'ocr_sessions.raw_text is immutable once set';
        END IF;
        IF OLD.normalized_result IS NOT NULL AND OLD.normalized_result IS DISTINCT FROM NEW.normalized_result THEN
            RAISE EXCEPTION 'ocr_sessions.normalized_result is immutable once set';
        END IF;
        IF OLD.overall_confidence IS NOT NULL AND OLD.overall_confidence IS DISTINCT FROM NEW.overall_confidence THEN
            RAISE EXCEPTION 'ocr_sessions.overall_confidence is immutable once set';
        END IF;
    END IF;

    -- supplement_logs: protect source and ocr_session_id.
    IF v_table = 'supplement_logs' THEN
        IF OLD.source IS DISTINCT FROM NEW.source THEN
            RAISE EXCEPTION 'supplement_logs.source is immutable';
        END IF;
        IF OLD.ocr_session_id IS NOT NULL AND OLD.ocr_session_id IS DISTINCT FROM NEW.ocr_session_id THEN
            RAISE EXCEPTION 'supplement_logs.ocr_session_id is immutable once set';
        END IF;
    END IF;

    -- nutrient_entries: protect audit fields.
    IF v_table = 'nutrient_entries' THEN
        IF OLD.supplement_log_id IS DISTINCT FROM NEW.supplement_log_id THEN
            RAISE EXCEPTION 'nutrient_entries.supplement_log_id is immutable';
        END IF;
        IF OLD.source_text IS NOT NULL AND OLD.source_text IS DISTINCT FROM NEW.source_text THEN
            RAISE EXCEPTION 'nutrient_entries.source_text is immutable once set';
        END IF;
        IF OLD.match_confidence IS NOT NULL AND OLD.match_confidence IS DISTINCT FROM NEW.match_confidence THEN
            RAISE EXCEPTION 'nutrient_entries.match_confidence is immutable once set';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

-- Apply to ocr_sessions
CREATE TRIGGER trg_ocr_sessions_immutable
    BEFORE UPDATE ON public.ocr_sessions
    FOR EACH ROW EXECUTE FUNCTION public.prevent_immutable_update();

-- Apply to supplement_logs
CREATE TRIGGER trg_supplement_logs_immutable
    BEFORE UPDATE ON public.supplement_logs
    FOR EACH ROW EXECUTE FUNCTION public.prevent_immutable_update();

-- Apply to nutrient_entries
CREATE TRIGGER trg_nutrient_entries_immutable
    BEFORE UPDATE ON public.nutrient_entries
    FOR EACH ROW EXECUTE FUNCTION public.prevent_immutable_update();


-- ---------------------------------------------------------------------------
-- NOTE: ocr_sessions RLS update policy (from migration 20260411000002) allows
-- authenticated users to UPDATE any column. The trigger above now enforces
-- immutability for audit fields, making that RLS policy safe. However, a future
-- tightening pass could restrict the authenticated UPDATE policy to only
-- allow status → 'dismissed' transitions using a row-level check.
-- That tightening is deferred to avoid breaking the current scaffold.
-- ---------------------------------------------------------------------------
