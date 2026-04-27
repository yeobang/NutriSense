-- =============================================================================
-- Migration: 20260411000002_rls_policies
-- Purpose  : Enable RLS and define per-table, per-operation policies.
-- Posture  : Default-deny. Explicit policies for every permitted operation.
--
-- Roles used:
--   anon            — unauthenticated requests (very limited access)
--   authenticated   — logged-in users (own data only)
--   service_role    — /backend-api server (bypasses RLS by default in Supabase)
--
-- service_role bypass note:
--   Supabase service_role already bypasses RLS at the PostgREST level.
--   The policies below are for authenticated (mobile) and anon clients.
--   Never expose the service_role key in nutriSenseApp/.
-- =============================================================================


-- ---------------------------------------------------------------------------
-- PROFILES
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Authenticated users can read their own profile.
CREATE POLICY "profiles_select_own"
    ON public.profiles FOR SELECT
    TO authenticated
    USING (auth.uid() = id);

-- Authenticated users can insert their own profile row (after sign-up).
CREATE POLICY "profiles_insert_own"
    ON public.profiles FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = id);

-- Authenticated users can update their own profile.
CREATE POLICY "profiles_update_own"
    ON public.profiles FOR UPDATE
    TO authenticated
    USING (auth.uid() = id)
    WITH CHECK (auth.uid() = id);

-- Authenticated users can delete their own profile (account deletion).
CREATE POLICY "profiles_delete_own"
    ON public.profiles FOR DELETE
    TO authenticated
    USING (auth.uid() = id);

-- No anon access to profiles.


-- ---------------------------------------------------------------------------
-- SUPPLEMENTS CATALOG
-- Global reference data: all authenticated users can read.
-- Only service_role (server) can write; no user-initiated mutations.
-- ---------------------------------------------------------------------------
ALTER TABLE public.supplements_catalog ENABLE ROW LEVEL SECURITY;

-- All authenticated users can browse the catalog.
CREATE POLICY "catalog_select_authenticated"
    ON public.supplements_catalog FOR SELECT
    TO authenticated
    USING (true);

-- No INSERT / UPDATE / DELETE for authenticated users.
-- service_role bypasses RLS; it is the only writer.

-- No anon access to the catalog.


-- ---------------------------------------------------------------------------
-- SUPPLEMENT LOGS
-- ---------------------------------------------------------------------------
ALTER TABLE public.supplement_logs ENABLE ROW LEVEL SECURITY;

-- Users can read their own supplement logs.
CREATE POLICY "supplement_logs_select_own"
    ON public.supplement_logs FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

-- Users can insert their own supplement logs.
-- Note: /backend-api uses service_role to write rows on behalf of the user
-- after OCR confirmation. Direct mobile insert is also permitted here for
-- manual entry flows.
CREATE POLICY "supplement_logs_insert_own"
    ON public.supplement_logs FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

-- Users can update their own supplement logs (edit name, quantity, notes).
CREATE POLICY "supplement_logs_update_own"
    ON public.supplement_logs FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- Users can delete their own supplement logs.
CREATE POLICY "supplement_logs_delete_own"
    ON public.supplement_logs FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);


-- ---------------------------------------------------------------------------
-- OCR SESSIONS
-- ---------------------------------------------------------------------------
ALTER TABLE public.ocr_sessions ENABLE ROW LEVEL SECURITY;

-- Users can read their own OCR sessions (to show history or retry).
CREATE POLICY "ocr_sessions_select_own"
    ON public.ocr_sessions FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

-- Users can insert OCR sessions (triggered by the mobile capture flow).
CREATE POLICY "ocr_sessions_insert_own"
    ON public.ocr_sessions FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

-- Users can update their own sessions (e.g. status = 'dismissed').
-- /backend-api uses service_role to update status = 'reviewed' after
-- saving confirmed supplement_logs.
CREATE POLICY "ocr_sessions_update_own"
    ON public.ocr_sessions FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- Users can delete their own OCR sessions (e.g. clear scan history).
CREATE POLICY "ocr_sessions_delete_own"
    ON public.ocr_sessions FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);
