-- =============================================================================
-- Migration: 20260411000009_supplement_log_rpc
-- Purpose  : Atomic stored procedure for POST /v1/supplements/log.
--
-- Why an RPC?
--   supabase-py REST client does not support multi-statement transactions.
--   All five steps below must succeed or roll back together. A single
--   SECURITY DEFINER function executed via PostgREST runs as one transaction.
--
-- Steps (inside one DB transaction):
--   1. Acquire advisory lock on (user_id, idempotency_key)   — prevents race
--   2. Check api_idempotency_keys                             — replay / conflict
--   3. Validate ocr_session ownership and status              — 404 / 403 / 409
--   4. INSERT supplement_logs
--   5. INSERT nutrient_entries  (one row per entry)
--   6. UPDATE ocr_sessions SET status='reviewed'              — if session provided
--   7. INSERT api_idempotency_keys                            — record for replay
--   8. RETURN JSONB response
--
-- Idempotency race condition:
--   pg_advisory_xact_lock serializes concurrent requests with the same
--   (user_id, idempotency_key) pair. The second request waits for the first
--   to commit, then sees the idempotency record in step 2 and returns the
--   cached response without performing any writes.
--
-- Called by: backend-api/app/services/supplement_service.py
-- =============================================================================

CREATE OR REPLACE FUNCTION public.create_supplement_log_tx(
    p_user_id           UUID,
    p_idempotency_key   TEXT,       -- NULL if client did not provide one
    p_request_hash      TEXT,       -- SHA-256 hex of canonical request body
    p_name              TEXT,
    p_frequency         TEXT,       -- NULL | 'daily' | 'twice_daily' | 'weekly' | 'as_needed'
    p_notes             TEXT,
    p_source            TEXT,       -- 'ocr' | 'manual'
    p_ocr_session_id    UUID,       -- NULL for manual entries
    p_nutrient_entries  JSONB       -- array of nutrient entry objects
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
-- SECURITY DEFINER: runs as the function owner (postgres / service_role equivalent).
-- This allows writes to tables whose RLS blocks authenticated users.
-- All caller-supplied values are parameterised; no dynamic SQL.
SET search_path = public
AS $$
DECLARE
    v_existing_hash     TEXT;
    v_existing_response JSONB;
    v_session_user      UUID;
    v_session_status    TEXT;
    v_log_id            UUID;
    v_entry             JSONB;
    v_entry_id          UUID;
    v_entry_ids         TEXT[]  := ARRAY[]::TEXT[];
    v_ocr_status        TEXT    := NULL;
    v_result            JSONB;
BEGIN

    -- -------------------------------------------------------------------------
    -- Step 1: Advisory lock — serialize concurrent requests for the same key.
    --
    -- pg_advisory_xact_lock is held until the surrounding transaction commits
    -- or rolls back. Two requests with the same (user_id, idempotency_key) will
    -- execute sequentially, not concurrently.
    --
    -- hashtext() returns int4; the two-argument form takes (int4, int4).
    -- Skipped when idempotency_key is NULL (non-idempotent request).
    -- -------------------------------------------------------------------------
    IF p_idempotency_key IS NOT NULL THEN
        PERFORM pg_advisory_xact_lock(
            hashtext(p_user_id::TEXT),
            hashtext(p_idempotency_key)
        );
    END IF;

    -- -------------------------------------------------------------------------
    -- Step 2: Idempotency check.
    --
    -- 2a. Matching hash  → replay: return the stored response verbatim (201).
    -- 2b. Different hash → conflict: the client reused a key for a new payload.
    -- 2c. Not found      → first execution, proceed.
    -- -------------------------------------------------------------------------
    IF p_idempotency_key IS NOT NULL THEN
        SELECT request_hash, response_snapshot
          INTO v_existing_hash, v_existing_response
          FROM public.api_idempotency_keys
         WHERE user_id         = p_user_id
           AND endpoint        = 'POST /v1/supplements/log'
           AND idempotency_key = p_idempotency_key;

        IF FOUND THEN
            IF v_existing_hash = p_request_hash THEN
                -- Identical retry — return cached response without any writes.
                RETURN v_existing_response;
            ELSE
                -- Same key, different payload — reject.
                RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'
                    USING HINT = 'idempotency_key was already used with a different request body';
            END IF;
        END IF;
    END IF;

    -- -------------------------------------------------------------------------
    -- Step 3: Validate ocr_session (if provided).
    --
    -- 3a. Session does not exist            → SESSION_NOT_FOUND  (404)
    -- 3b. Session belongs to another user   → SESSION_FORBIDDEN  (403)
    -- 3c. Session is already reviewed       → SESSION_ALREADY_REVIEWED (409)
    -- -------------------------------------------------------------------------
    IF p_ocr_session_id IS NOT NULL THEN
        SELECT user_id, status
          INTO v_session_user, v_session_status
          FROM public.ocr_sessions
         WHERE id = p_ocr_session_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'SESSION_NOT_FOUND'
                USING HINT = 'ocr_session_id does not exist';
        END IF;

        IF v_session_user IS DISTINCT FROM p_user_id THEN
            RAISE EXCEPTION 'SESSION_FORBIDDEN'
                USING HINT = 'ocr_session_id belongs to another user';
        END IF;

        IF v_session_status = 'reviewed' THEN
            RAISE EXCEPTION 'SESSION_ALREADY_REVIEWED'
                USING HINT = 'ocr session has already been confirmed';
        END IF;
    END IF;

    -- -------------------------------------------------------------------------
    -- Step 4: INSERT supplement_logs
    -- -------------------------------------------------------------------------
    INSERT INTO public.supplement_logs (
        user_id,
        name,
        frequency,
        notes,
        source,
        ocr_session_id
    )
    VALUES (
        p_user_id,
        p_name,
        p_frequency,
        p_notes,
        p_source,
        p_ocr_session_id
    )
    RETURNING id INTO v_log_id;

    -- -------------------------------------------------------------------------
    -- Step 5: INSERT nutrient_entries — one row per element in p_nutrient_entries.
    --
    -- catalog_id and match_confidence are cast explicitly; NULL is preserved
    -- when the JSON field is absent or null.
    -- -------------------------------------------------------------------------
    FOR v_entry IN SELECT * FROM jsonb_array_elements(p_nutrient_entries)
    LOOP
        INSERT INTO public.nutrient_entries (
            supplement_log_id,
            catalog_id,
            name,
            quantity,
            unit,
            source_text,
            match_confidence
        )
        VALUES (
            v_log_id,
            CASE WHEN (v_entry->>'catalog_id') IS NOT NULL
                 THEN (v_entry->>'catalog_id')::UUID
                 ELSE NULL END,
            v_entry->>'name',
            CASE WHEN (v_entry->>'quantity') IS NOT NULL
                 THEN (v_entry->>'quantity')::NUMERIC
                 ELSE NULL END,
            v_entry->>'unit',
            v_entry->>'source_text',
            CASE WHEN (v_entry->>'match_confidence') IS NOT NULL
                 THEN (v_entry->>'match_confidence')::NUMERIC
                 ELSE NULL END
        )
        RETURNING id::TEXT INTO v_entry_id;

        v_entry_ids := array_append(v_entry_ids, v_entry_id::TEXT);
    END LOOP;

    -- -------------------------------------------------------------------------
    -- Step 6: Transition ocr_session to 'reviewed' (only if provided).
    -- -------------------------------------------------------------------------
    IF p_ocr_session_id IS NOT NULL THEN
        UPDATE public.ocr_sessions
           SET status      = 'reviewed',
               reviewed_at = NOW()
         WHERE id = p_ocr_session_id;

        v_ocr_status := 'reviewed';
    END IF;

    -- -------------------------------------------------------------------------
    -- Step 7: Build response payload.
    -- -------------------------------------------------------------------------
    v_result := jsonb_build_object(
        'supplement_log_id',  v_log_id::TEXT,
        'nutrient_entry_ids', to_jsonb(v_entry_ids),
        'ocr_session_status', v_ocr_status,
        'limitations',        '[]'::JSONB
    );

    -- -------------------------------------------------------------------------
    -- Step 8: Record idempotency key (inside the same transaction).
    --
    -- ON CONFLICT DO NOTHING: if two requests raced past step 2 simultaneously
    -- (before advisory lock was added), the second INSERT is silently ignored.
    -- Both return the same v_result because they had the same request_hash.
    -- -------------------------------------------------------------------------
    IF p_idempotency_key IS NOT NULL THEN
        INSERT INTO public.api_idempotency_keys (
            user_id,
            endpoint,
            idempotency_key,
            request_hash,
            response_snapshot
        )
        VALUES (
            p_user_id,
            'POST /v1/supplements/log',
            p_idempotency_key,
            p_request_hash,
            v_result
        )
        ON CONFLICT (user_id, endpoint, idempotency_key) DO NOTHING;
    END IF;

    RETURN v_result;
END;
$$;

COMMENT ON FUNCTION public.create_supplement_log_tx IS
    'Atomic supplement log creation. Called exclusively by /backend-api (service_role). '
    'Handles idempotency, multi-table write, and ocr_session transition in one transaction. '
    'See backend-api/app/services/supplement_service.py for the call site.';

-- Grant execute to service_role (supabase-py uses service_role key).
-- authenticated role must NOT call this directly — auth enforcement is in /backend-api.
GRANT EXECUTE ON FUNCTION public.create_supplement_log_tx TO service_role;
REVOKE EXECUTE ON FUNCTION public.create_supplement_log_tx FROM authenticated, anon;
