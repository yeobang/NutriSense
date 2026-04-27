-- =============================================================================
-- Migration: 20260427000300_recent_state_logs
-- Purpose  : Persist recent-state snapshots (fatigue, stress, etc.) submitted
--            at the start of the scan flow. Passed to the AI assistant as context.
-- Decision : Persist per-session (not ephemeral) — supports future UX history
--            and allows the AI to reference past states. See domain-model.md.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.recent_state_logs (
    id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    fatigue             BOOLEAN     NOT NULL DEFAULT false,
    poor_sleep          BOOLEAN     NOT NULL DEFAULT false,
    stress              BOOLEAN     NOT NULL DEFAULT false,
    stomach_discomfort  BOOLEAN     NOT NULL DEFAULT false,
    custom_note         TEXT        CHECK (char_length(custom_note) <= 200),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.recent_state_logs IS
    'User-reported recent state captured before or during a scan session. '
    'Passed to POST /v1/ai/explain as context. Persisted for history and audit.';

CREATE INDEX IF NOT EXISTS idx_recent_state_logs_user
    ON public.recent_state_logs (user_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
ALTER TABLE public.recent_state_logs ENABLE ROW LEVEL SECURITY;

-- Users may read their own logs.
CREATE POLICY "recent_state_logs_select_own"
    ON public.recent_state_logs
    FOR SELECT
    TO authenticated
    USING (user_id = auth.uid());

-- Users may insert their own logs (the app writes this directly).
CREATE POLICY "recent_state_logs_insert_own"
    ON public.recent_state_logs
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = auth.uid());
