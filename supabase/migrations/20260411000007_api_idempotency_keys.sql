-- =============================================================================
-- Migration: 20260411000007_api_idempotency_keys
-- Purpose  : Create api_idempotency_keys table to persist idempotency state
--            for POST /v1/supplements/log (and future endpoints).
-- Author   : Team
-- Date     : 2026-04-11
--
-- Decisions recorded in:
--   docs/product/api-contracts.md — POST /v1/supplements/log idempotency semantics
--   docs/product/domain-model.md  — entity does not appear as a domain entity
--                                   (it is infrastructure, not health data)
--
-- Who writes: /backend-api (service_role) only, at the start of each
--             idempotent request before performing the write.
-- Who reads : /backend-api (service_role) only, to check for prior execution.
--             Authenticated users can read their own records (debugging only).
-- Mutability: Rows are INSERT-only once committed. No UPDATEs are permitted.
--
-- Idempotency contract:
--   1. /backend-api receives POST /v1/supplements/log with idempotency_key
--   2. It looks up (user_id, endpoint, idempotency_key) in this table
--   3a. Not found → proceed; INSERT the row; write supplement_logs + nutrient_entries
--   3b. Found with matching request_hash → return response_snapshot as-is (201)
--   3c. Found with mismatched request_hash → return 409 IDEMPOTENCY_CONFLICT
--
-- Scope: idempotency_key is scoped to (user_id, endpoint). The same key
--        value may be reused across different users or different endpoints
--        without conflict.
-- =============================================================================


CREATE TABLE IF NOT EXISTS public.api_idempotency_keys (
    id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Scoping: key is valid within (user_id, endpoint).
    user_id             UUID        NOT NULL
                            REFERENCES public.profiles(id) ON DELETE CASCADE,

    -- Endpoint identifier string. Matches the versioned route path.
    -- Example: 'POST /v1/supplements/log'
    -- Use the full method + path, not just the path, to avoid cross-endpoint collisions.
    endpoint            TEXT        NOT NULL,

    -- Client-generated idempotency key (UUID or opaque string, max 128 chars).
    -- Scoped to (user_id, endpoint); need not be globally unique.
    idempotency_key     TEXT        NOT NULL,

    -- SHA-256 (or equivalent) hash of the canonical request body.
    -- Used to detect IDEMPOTENCY_CONFLICT (same key, different payload).
    -- Store as hex string. Do not store raw request body — it may contain
    -- health data that should not be persisted here.
    request_hash        TEXT        NOT NULL,

    -- Full response body that was returned for the first successful execution.
    -- Shape matches the 201 response of the corresponding endpoint.
    -- /backend-api returns this verbatim on repeated calls.
    response_snapshot   JSONB       NOT NULL,

    -- Set once on creation. Used by a future retention/purge job.
    -- Recommendation: purge rows older than 24 hours (or 7 days for safety window).
    -- These rows are infrastructure, not user health data.
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- ---------------------------------------------------------------------------
    -- Uniqueness: only one record per (user, endpoint, key) tuple.
    -- Enforced at DB level to prevent race conditions on concurrent retries.
    -- /backend-api must handle the unique constraint violation (23505) gracefully
    -- and re-query the existing record to return the cached response.
    -- ---------------------------------------------------------------------------
    CONSTRAINT uq_idempotency_user_endpoint_key
        UNIQUE (user_id, endpoint, idempotency_key)
);

-- Index for fast lookup on the unique constraint columns.
-- The UNIQUE constraint creates an index automatically, but an explicit index
-- is defined here for documentation clarity and to support prefix scans
-- (user_id only, or user_id + endpoint).
CREATE INDEX IF NOT EXISTS idx_api_idempotency_keys_lookup
    ON public.api_idempotency_keys (user_id, endpoint, idempotency_key);

-- Index for retention purge queries (purge old records by age).
CREATE INDEX IF NOT EXISTS idx_api_idempotency_keys_created_at
    ON public.api_idempotency_keys (created_at);

COMMENT ON TABLE public.api_idempotency_keys IS
    'Infrastructure table. Persists idempotency state for POST endpoints. '
    'Written by /backend-api (service_role) only. Rows are immutable after INSERT. '
    'Not a domain entity; does not represent user health data.';
COMMENT ON COLUMN public.api_idempotency_keys.endpoint IS
    'Versioned route: e.g. ''POST /v1/supplements/log''. Scopes the idempotency_key.';
COMMENT ON COLUMN public.api_idempotency_keys.idempotency_key IS
    'Client-generated key, scoped to (user_id, endpoint). UUID recommended.';
COMMENT ON COLUMN public.api_idempotency_keys.request_hash IS
    'Hash of the canonical request body (SHA-256 hex). Used for conflict detection. '
    'No raw health data stored here.';
COMMENT ON COLUMN public.api_idempotency_keys.response_snapshot IS
    'Full 2xx response body returned on first execution. Returned verbatim on replay.';


-- ---------------------------------------------------------------------------
-- RLS for api_idempotency_keys
-- ---------------------------------------------------------------------------
ALTER TABLE public.api_idempotency_keys ENABLE ROW LEVEL SECURITY;

-- Authenticated users can read their own idempotency records.
-- This supports client-side debugging ("was my request processed?") but is
-- not required for the idempotency protocol, which is handled server-side.
CREATE POLICY "api_idempotency_keys_select_own"
    ON public.api_idempotency_keys FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

-- No INSERT / UPDATE / DELETE for authenticated users.
-- All writes are performed by /backend-api (service_role).
-- service_role bypasses RLS by default in Supabase.


-- ---------------------------------------------------------------------------
-- Retention note (implementation TBD):
--
-- api_idempotency_keys rows are infrastructure, not health data.
-- Recommended retention: 7 days from created_at.
--
-- Purge query (for pg_cron or Edge Function):
--   DELETE FROM public.api_idempotency_keys
--   WHERE created_at < NOW() - INTERVAL '7 days';
--
-- This table does not contain user health data, so shorter retention is safe.
-- ---------------------------------------------------------------------------
