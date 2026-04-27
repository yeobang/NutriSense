-- =============================================================================
-- Migration: 20260411000006_ocr_sessions_rls_tighten
-- Purpose  : Tighten ocr_sessions UPDATE enforcement so that authenticated
--            users may ONLY transition status: pending → dismissed.
--            Removes the overly-permissive policy from 20260411000002.
-- Author   : Team
-- Date     : 2026-04-11
--
-- Background:
--   Migration 20260411000002 added "ocr_sessions_update_own", which allowed
--   authenticated users to UPDATE any mutable column on their own sessions.
--   Migration 20260411000003 added immutable-field triggers (prevent_immutable_update)
--   to protect raw_text, normalized_result, overall_confidence, image_storage_path,
--   but noted that tightening the UPDATE policy was deferred. This migration
--   resolves that open item.
--
-- After this migration, authenticated clients:
--   ✓  May: UPDATE SET status = 'dismissed' on a pending session they own
--   ✗  May not: set status = 'reviewed' (blocked by RLS WITH CHECK)
--   ✗  May not: change reviewed_at (blocked by enforce_ocr_session_client_update trigger)
--   ✗  May not: change raw_text / normalized_result / overall_confidence / image_storage_path
--              (blocked by prevent_immutable_update trigger from migration 000003)
--
-- service_role (/backend-api) bypasses RLS and retains full UPDATE access.
-- The immutable-field trigger (000003) still fires for service_role.
-- The enforce_ocr_session_client_update trigger skips service_role calls.
-- =============================================================================


-- ---------------------------------------------------------------------------
-- Step 1: Drop the overly permissive UPDATE policy from 20260411000002.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "ocr_sessions_update_own" ON public.ocr_sessions;


-- ---------------------------------------------------------------------------
-- Step 2: Replace with a tightly scoped policy.
--
-- USING  — only rows owned by the caller and currently in 'pending' state
--          can be targeted by UPDATE. A non-pending session (reviewed /
--          dismissed) is invisible to UPDATE; the client receives 403.
--
-- WITH CHECK — after the UPDATE, status must equal 'dismissed'.
--              This prevents clients from writing status = 'reviewed'.
-- ---------------------------------------------------------------------------
CREATE POLICY "ocr_sessions_dismiss_own"
    ON public.ocr_sessions FOR UPDATE
    TO authenticated
    USING (
        auth.uid() = user_id
        AND status = 'pending'      -- only pending sessions can be dismissed
    )
    WITH CHECK (
        auth.uid() = user_id
        AND status = 'dismissed'    -- new status must be exactly 'dismissed'
    );


-- ---------------------------------------------------------------------------
-- Step 3: Trigger to block authenticated callers from modifying reviewed_at.
--
-- The RLS policy above blocks status = 'reviewed', but RLS WITH CHECK cannot
-- prevent authenticated users from also changing reviewed_at in the same
-- UPDATE that sets status = 'dismissed'.
--
-- This trigger fills that gap. It reads the JWT role set by Supabase
-- PostgREST (request.jwt.claim.role). Authenticated mobile calls always
-- carry role = 'authenticated'. Service_role calls and direct DB calls
-- carry a different or absent value and are not restricted.
--
-- reviewed_at is set exclusively by /backend-api (service_role):
--   - status = 'reviewed':  set as part of the supplement-log write transaction
--   - status = 'dismissed': set by a follow-up service_role UPDATE (or a
--                           separate DB trigger, if desired in a future migration)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_ocr_session_client_update()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    v_jwt_role TEXT;
BEGIN
    -- current_setting returns NULL or '' when there is no PostgREST JWT context
    -- (i.e., for direct DB connections and service_role paths).
    v_jwt_role := current_setting('request.jwt.claim.role', true);

    IF v_jwt_role = 'authenticated' THEN
        IF OLD.reviewed_at IS DISTINCT FROM NEW.reviewed_at THEN
            RAISE EXCEPTION
                'ocr_sessions.reviewed_at may only be written by the backend service (service_role). '
                'Authenticated clients may only set status = ''dismissed''. row_id=%', OLD.id;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_ocr_sessions_client_update
    BEFORE UPDATE ON public.ocr_sessions
    FOR EACH ROW EXECUTE FUNCTION public.enforce_ocr_session_client_update();


-- ---------------------------------------------------------------------------
-- Step 4: 90-day retention placeholder for ocr_sessions.
--
-- POLICY (decided in docs/product/domain-model.md):
--   ocr_sessions rows: hard-delete eligible 90 days after reviewed_at
--                      (or created_at if never reviewed).
--   Associated Supabase Storage objects (image_storage_path): deleted with
--   the row or immediately before the row is deleted.
--
-- IMPLEMENTATION: NOT YET BUILT. Choose one of the following approaches
-- before production launch. Log the decision in docs/product/portfolio-log.md.
--
-- Option A — pg_cron (Supabase add-on, self-contained):
--   SELECT cron.schedule(
--     'purge-old-ocr-sessions',
--     '0 3 * * *',   -- daily at 03:00 UTC
--     $$
--       DELETE FROM public.ocr_sessions
--       WHERE COALESCE(reviewed_at, created_at) < NOW() - INTERVAL '90 days';
--     $$
--   );
--   Note: pg_cron cannot call Supabase Storage APIs directly. A companion
--   Edge Function must delete the associated Storage objects before (or as)
--   the rows are deleted.
--
-- Option B — Supabase Edge Function on a CRON schedule:
--   - Function reads ocr_sessions WHERE COALESCE(reviewed_at, created_at) < 90 days ago
--   - Deletes Storage objects via Supabase Storage API (using service_role key)
--   - Deletes ocr_sessions rows
--   - Schedule via Supabase Dashboard → Edge Functions → Scheduled invocations
--
-- Option C — External cron (GitHub Actions, Cloud Scheduler, etc.):
--   - Calls a protected /v1/admin/purge-ocr endpoint on /backend-api
--   - backend-api performs the Storage + DB cleanup in one transaction
--
-- Required before production:
--   [ ] Choose option and implement
--   [ ] Add cleanup logic for Storage objects BEFORE row deletion
--       (or use a BEFORE DELETE trigger to clear image_storage_path and call
--        a cleanup function, though Storage API calls from triggers are not
--        supported natively)
--   [ ] Add index to accelerate the purge query:
--       CREATE INDEX idx_ocr_sessions_purge_window
--           ON public.ocr_sessions (COALESCE(reviewed_at, created_at))
--           WHERE status IN ('reviewed', 'dismissed');
--   [ ] Test that ON DELETE CASCADE from ocr_sessions → supplement_logs.ocr_session_id
--       is SET NULL, not CASCADE (confirmed: migration 000003 uses ON DELETE SET NULL).
-- ---------------------------------------------------------------------------
