-- =============================================================================
-- Migration: 20260513000200_b020_history_adherence
-- Purpose  : Close the B020 data gaps:
--            - supplement metadata beyond product name
--            - intake schedule fields beyond coarse frequency
--            - original OCR label image retained on supplement_logs
--            - daily supplement adherence ledger
--            - recent_state_logs can be edited by the owner
-- =============================================================================

ALTER TABLE public.supplement_logs
    ADD COLUMN IF NOT EXISTS brand TEXT CHECK (brand IS NULL OR char_length(brand) <= 120),
    ADD COLUMN IF NOT EXISTS sku TEXT CHECK (sku IS NULL OR char_length(sku) <= 120),
    ADD COLUMN IF NOT EXISTS batch_number TEXT CHECK (batch_number IS NULL OR char_length(batch_number) <= 120),
    ADD COLUMN IF NOT EXISTS time_of_day TIME,
    ADD COLUMN IF NOT EXISTS with_food BOOLEAN,
    ADD COLUMN IF NOT EXISTS every_other_day BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS label_image_path TEXT;

COMMENT ON COLUMN public.supplement_logs.brand IS
    'Optional brand/manufacturer label entered by the user or OCR flow.';
COMMENT ON COLUMN public.supplement_logs.sku IS
    'Optional product SKU or store identifier. User-owned metadata, not canonical catalog identity.';
COMMENT ON COLUMN public.supplement_logs.batch_number IS
    'Optional lot/batch number captured from the product label for user audit history.';
COMMENT ON COLUMN public.supplement_logs.time_of_day IS
    'Optional intended intake time. Complements frequency; not a proof of actual intake.';
COMMENT ON COLUMN public.supplement_logs.with_food IS
    'Optional intended intake instruction.';
COMMENT ON COLUMN public.supplement_logs.every_other_day IS
    'True when the intended schedule is every other day. Kept separate from the legacy frequency enum.';
COMMENT ON COLUMN public.supplement_logs.label_image_path IS
    'Original OCR label image path copied from ocr_sessions.image_storage_path when a scanned product is saved.';

CREATE INDEX IF NOT EXISTS idx_supplement_logs_user_brand
    ON public.supplement_logs (user_id, brand)
    WHERE brand IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.supplement_adherence_logs (
    id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    supplement_log_id   UUID        NOT NULL REFERENCES public.supplement_logs(id) ON DELETE CASCADE,
    log_date            DATE        NOT NULL DEFAULT CURRENT_DATE,
    taken               BOOLEAN     NOT NULL DEFAULT true,
    taken_at            TIMESTAMPTZ,
    skipped_reason      TEXT        CHECK (skipped_reason IS NULL OR char_length(skipped_reason) <= 120),
    note                TEXT        CHECK (note IS NULL OR char_length(note) <= 200),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT supplement_adherence_logs_user_supp_date_key
        UNIQUE (user_id, supplement_log_id, log_date)
);

COMMENT ON TABLE public.supplement_adherence_logs IS
    'Daily actual intake ledger. supplement_logs.active remains stack intent; this table records whether a specific product was taken on a specific date.';
COMMENT ON COLUMN public.supplement_adherence_logs.taken IS
    'True when the user marked the supplement as taken for log_date; false can represent an explicit skip.';

CREATE INDEX IF NOT EXISTS idx_supplement_adherence_logs_user_date
    ON public.supplement_adherence_logs (user_id, log_date DESC);

CREATE INDEX IF NOT EXISTS idx_supplement_adherence_logs_supplement_date
    ON public.supplement_adherence_logs (supplement_log_id, log_date DESC);

ALTER TABLE public.supplement_adherence_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "supplement_adherence_logs_select_own"
    ON public.supplement_adherence_logs
    FOR SELECT
    TO authenticated
    USING (user_id = auth.uid());

CREATE POLICY "supplement_adherence_logs_insert_own"
    ON public.supplement_adherence_logs
    FOR INSERT
    TO authenticated
    WITH CHECK (
        user_id = auth.uid()
        AND EXISTS (
            SELECT 1
              FROM public.supplement_logs sl
             WHERE sl.id = supplement_adherence_logs.supplement_log_id
               AND sl.user_id = auth.uid()
        )
    );

CREATE POLICY "supplement_adherence_logs_update_own"
    ON public.supplement_adherence_logs
    FOR UPDATE
    TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (
        user_id = auth.uid()
        AND EXISTS (
            SELECT 1
              FROM public.supplement_logs sl
             WHERE sl.id = supplement_adherence_logs.supplement_log_id
               AND sl.user_id = auth.uid()
        )
    );

CREATE POLICY "supplement_adherence_logs_delete_own"
    ON public.supplement_adherence_logs
    FOR DELETE
    TO authenticated
    USING (user_id = auth.uid());

DROP TRIGGER IF EXISTS trg_supplement_adherence_logs_updated_at
    ON public.supplement_adherence_logs;
CREATE TRIGGER trg_supplement_adherence_logs_updated_at
    BEFORE UPDATE ON public.supplement_adherence_logs
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- recent_state_logs already had SELECT/INSERT policies; B020 needs past-row edits.
CREATE POLICY "recent_state_logs_update_own"
    ON public.recent_state_logs
    FOR UPDATE
    TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

-- Keep retention metadata explicit: adherence is user history, not a TTL table.
INSERT INTO public.retention_policy (table_name, ttl_days, age_column, rationale)
VALUES (
    'supplement_adherence_logs',
    NULL,
    'log_date',
    'Actual supplement intake history is user-owned longitudinal data and is deleted only by account deletion or user action.'
)
ON CONFLICT (table_name) DO UPDATE
SET ttl_days = EXCLUDED.ttl_days,
    age_column = EXCLUDED.age_column,
    rationale = EXCLUDED.rationale;
