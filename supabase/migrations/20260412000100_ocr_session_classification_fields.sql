-- =============================================================================
-- Migration: 20260412000100_ocr_session_classification_fields
-- Purpose  : Persist OCR-backed product classification on ocr_sessions.
-- Author   : Team
-- Date     : 2026-04-12
--
-- Why:
--   backend-api/app/services/ocr_service.py writes product_type metadata after
--   OCR normalization, and backend-api/app/services/analysis_service.py now
--   uses these persisted fields as the analysis gate source of truth.
-- =============================================================================

ALTER TABLE public.ocr_sessions
    ADD COLUMN IF NOT EXISTS product_type TEXT
        CHECK (product_type IN ('supplement', 'medicine', 'food', 'unknown'));

ALTER TABLE public.ocr_sessions
    ADD COLUMN IF NOT EXISTS product_type_confidence NUMERIC(4, 3)
        CHECK (product_type_confidence BETWEEN 0 AND 1);

ALTER TABLE public.ocr_sessions
    ADD COLUMN IF NOT EXISTS classification_source TEXT;

COMMENT ON COLUMN public.ocr_sessions.product_type IS
    'OCR-backed product classification used as the analysis gate source of truth.';
COMMENT ON COLUMN public.ocr_sessions.product_type_confidence IS
    'Classifier confidence for product_type (0.000-1.000).';
COMMENT ON COLUMN public.ocr_sessions.classification_source IS
    'Identifier for the classification implementation that produced product_type.';


-- Keep OCR audit fields immutable after first write.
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
        IF OLD.product_type IS NOT NULL AND OLD.product_type IS DISTINCT FROM NEW.product_type THEN
            RAISE EXCEPTION 'ocr_sessions.product_type is immutable once set';
        END IF;
        IF OLD.product_type_confidence IS NOT NULL
           AND OLD.product_type_confidence IS DISTINCT FROM NEW.product_type_confidence THEN
            RAISE EXCEPTION 'ocr_sessions.product_type_confidence is immutable once set';
        END IF;
        IF OLD.classification_source IS NOT NULL
           AND OLD.classification_source IS DISTINCT FROM NEW.classification_source THEN
            RAISE EXCEPTION 'ocr_sessions.classification_source is immutable once set';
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
