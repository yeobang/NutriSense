-- =============================================================================
-- Migration: 20260427000200_ai_explanations
-- Purpose  : Store AI assistant responses for auditability and safety review.
--            Written exclusively by backend-api (service_role). Never by the app.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.ai_explanations (
    id                      UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    analysis_run_id         UUID        NOT NULL REFERENCES public.analysis_runs(id) ON DELETE CASCADE,
    -- SHA-256 hash of the assembled context sent to the AI (for deduplication / cache audit).
    request_context_hash    TEXT,
    -- Full structured response from the AI (summary, caution_notes, suggested_actions, disclaimer).
    response_json           JSONB       NOT NULL,
    model_version           TEXT        NOT NULL,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.ai_explanations IS
    'AI assistant responses keyed to analysis runs. Written by backend-api only. '
    'Used for auditability, safety review, and deduplication.';

COMMENT ON COLUMN public.ai_explanations.response_json IS
    'Structured response: {summary, caution_notes[], suggested_actions[], disclaimer, model_version}';

COMMENT ON COLUMN public.ai_explanations.request_context_hash IS
    'SHA-256 of the assembled prompt context. Allows cache hit detection without storing PII.';

CREATE INDEX IF NOT EXISTS idx_ai_explanations_user
    ON public.ai_explanations (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_explanations_run
    ON public.ai_explanations (analysis_run_id);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
ALTER TABLE public.ai_explanations ENABLE ROW LEVEL SECURITY;

-- Users may read only their own explanations.
CREATE POLICY "ai_explanations_select_own"
    ON public.ai_explanations
    FOR SELECT
    TO authenticated
    USING (user_id = auth.uid());

-- Only service_role may write (backend-api). No INSERT policy for authenticated.
