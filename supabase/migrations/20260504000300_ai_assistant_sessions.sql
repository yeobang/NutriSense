-- =============================================================================
-- Migration: 20260504000300_ai_assistant_sessions
-- Purpose  : Per-call audit log of AI Condition Assistant sessions. Replaces
--            the older ai_explanations table for the post-pivot path that
--            consumes recovery + stack + evidence context. The legacy
--            ai_explanations table is preserved untouched for prior data.
-- Author   : Claude Code
-- Date     : 2026-05-04
--
-- Context (see docs/product/pharmacist-review.md and ai-assistant.md):
--   - Every AI call records the full context_hash, the cited evidence card
--     ids+versions, and the response. This makes it possible to replay an
--     AI response against the exact card content that was used.
--   - Raw prompt is NOT logged here (contains user health data); only the
--     hash. The full prompt is reconstructable from upstream snapshots.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.ai_assistant_sessions (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,

    -- Optional links to the specific deterministic snapshots this AI call grounded in.
    analysis_run_id UUID        REFERENCES public.analysis_runs(id) ON DELETE SET NULL,
    recovery_summary_id UUID    REFERENCES public.recovery_summaries(id) ON DELETE SET NULL,

    -- SHA-256 of the full assembled prompt context (profile + recovery + stack +
    -- recent_state + cited cards). Lets us detect duplicates and audit replays.
    request_context_hash TEXT   NOT NULL,

    -- LLM provider info. e.g. 'llama-3.3-70b-versatile' (Groq).
    model_version   TEXT        NOT NULL,

    -- Response payload. Shape per ai-assistant.md "Output structure":
    -- {"summary":"...","caution_notes":[...],"suggested_actions":[...],
    --  "disclaimer":"...","cited_evidence_card_ids":[...]}
    response_json   JSONB       NOT NULL,

    -- Convenience denormalization: cited card ids + versions. Lets retrieval
    -- queries answer "which cards has this user been shown?" without re-parsing.
    -- Shape: [{"card_id":"<uuid>","card_version":N}, ...]
    cited_evidence_cards JSONB  NOT NULL DEFAULT '[]'::jsonb,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_assistant_sessions_user_created
    ON public.ai_assistant_sessions (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_assistant_sessions_analysis_run
    ON public.ai_assistant_sessions (analysis_run_id)
    WHERE analysis_run_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ai_assistant_sessions_recovery_summary
    ON public.ai_assistant_sessions (recovery_summary_id)
    WHERE recovery_summary_id IS NOT NULL;

ALTER TABLE public.ai_assistant_sessions ENABLE ROW LEVEL SECURITY;

-- Authenticated users read their own sessions. Service-role writes.
CREATE POLICY "ai_assistant_sessions_select_own"
    ON public.ai_assistant_sessions
    FOR SELECT TO authenticated
    USING (user_id = auth.uid());

-- Block UPDATE / DELETE — sessions are immutable audit records.
CREATE OR REPLACE FUNCTION public.ai_assistant_sessions_block_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'ai_assistant_sessions is immutable (UPDATE / DELETE prohibited)';
END;
$$;

DROP TRIGGER IF EXISTS trg_ai_assistant_sessions_immutable ON public.ai_assistant_sessions;
CREATE TRIGGER trg_ai_assistant_sessions_immutable
    BEFORE UPDATE OR DELETE ON public.ai_assistant_sessions
    FOR EACH ROW EXECUTE FUNCTION public.ai_assistant_sessions_block_mutation();

COMMENT ON TABLE public.ai_assistant_sessions IS
    'Per-call audit log of AI Condition Assistant responses. Immutable. '
    'Records context_hash + cited card versions for replay; never the raw prompt.';
