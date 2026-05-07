-- =============================================================================
-- Migration: 20260504000400_fix_immutable_triggers
-- Purpose  : Restrict the "block mutation" triggers on ai_assistant_sessions
--            and expert_review_audit to UPDATEs only. DELETE must be allowed
--            so that ON DELETE CASCADE from auth.users -> profiles propagates
--            cleanly when a user is deleted.
-- Author   : Claude Code
-- Date     : 2026-05-05
--
-- Discovered during e2e: deleting a test user via Supabase auth admin API
-- raised "Database error deleting user" because the cascade hit the immutable
-- trigger and rejected the DELETE.
-- =============================================================================

-- ai_assistant_sessions: block UPDATE only.
DROP TRIGGER IF EXISTS trg_ai_assistant_sessions_immutable ON public.ai_assistant_sessions;

CREATE OR REPLACE FUNCTION public.ai_assistant_sessions_block_update()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'ai_assistant_sessions is immutable (UPDATE prohibited; DELETE allowed for cascades)';
END;
$$;

CREATE TRIGGER trg_ai_assistant_sessions_block_update
    BEFORE UPDATE ON public.ai_assistant_sessions
    FOR EACH ROW EXECUTE FUNCTION public.ai_assistant_sessions_block_update();

-- expert_review_audit: block UPDATE only.
DROP TRIGGER IF EXISTS trg_expert_review_audit_no_update ON public.expert_review_audit;

CREATE OR REPLACE FUNCTION public.expert_review_audit_block_update()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'expert_review_audit is append-only (UPDATE prohibited; DELETE allowed for cascades)';
END;
$$;

CREATE TRIGGER trg_expert_review_audit_block_update
    BEFORE UPDATE ON public.expert_review_audit
    FOR EACH ROW EXECUTE FUNCTION public.expert_review_audit_block_update();

COMMENT ON FUNCTION public.ai_assistant_sessions_block_update IS
    'Block UPDATEs on ai_assistant_sessions (audit log invariant). '
    'DELETE is allowed so ON DELETE CASCADE can clean up after user deletion.';

COMMENT ON FUNCTION public.expert_review_audit_block_update IS
    'Block UPDATEs on expert_review_audit (audit log invariant). '
    'DELETE is allowed so ON DELETE CASCADE can clean up after user deletion.';
