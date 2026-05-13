-- =============================================================================
-- Migration: 20260513000300_b020_supplement_log_rpc_metadata
-- Purpose  : Extend create_supplement_log_tx with B020 supplement metadata.
--            Existing callers remain valid because new parameters default NULL.
-- =============================================================================

DROP FUNCTION IF EXISTS public.create_supplement_log_tx(
    UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, JSONB
);

DROP FUNCTION IF EXISTS public.create_supplement_log_tx(
    UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, JSONB,
    TEXT, TEXT, TEXT, TIME, BOOLEAN, BOOLEAN
);

CREATE OR REPLACE FUNCTION public.create_supplement_log_tx(
    p_user_id           UUID,
    p_idempotency_key   TEXT,
    p_request_hash      TEXT,
    p_name              TEXT,
    p_frequency         TEXT,
    p_notes             TEXT,
    p_source            TEXT,
    p_ocr_session_id    UUID,
    p_nutrient_entries  JSONB,
    p_brand             TEXT DEFAULT NULL,
    p_sku               TEXT DEFAULT NULL,
    p_batch_number      TEXT DEFAULT NULL,
    p_time_of_day       TIME DEFAULT NULL,
    p_with_food         BOOLEAN DEFAULT NULL,
    p_every_other_day   BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_existing_hash     TEXT;
    v_existing_response JSONB;
    v_session_user      UUID;
    v_session_status    TEXT;
    v_session_image     TEXT;
    v_log_id            UUID;
    v_entry             JSONB;
    v_entry_id          UUID;
    v_entry_ids         TEXT[]  := ARRAY[]::TEXT[];
    v_ocr_status        TEXT    := NULL;
    v_result            JSONB;
BEGIN
    IF p_idempotency_key IS NOT NULL THEN
        PERFORM pg_advisory_xact_lock(
            hashtext(p_user_id::TEXT),
            hashtext(p_idempotency_key)
        );
    END IF;

    IF p_idempotency_key IS NOT NULL THEN
        SELECT request_hash, response_snapshot
          INTO v_existing_hash, v_existing_response
          FROM public.api_idempotency_keys
         WHERE user_id         = p_user_id
           AND endpoint        = 'POST /v1/supplements/log'
           AND idempotency_key = p_idempotency_key;

        IF FOUND THEN
            IF v_existing_hash = p_request_hash THEN
                RETURN v_existing_response;
            ELSE
                RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'
                    USING HINT = 'idempotency_key was already used with a different request body';
            END IF;
        END IF;
    END IF;

    IF p_ocr_session_id IS NOT NULL THEN
        SELECT user_id, status, image_storage_path
          INTO v_session_user, v_session_status, v_session_image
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

    INSERT INTO public.supplement_logs (
        user_id,
        name,
        frequency,
        notes,
        source,
        ocr_session_id,
        brand,
        sku,
        batch_number,
        time_of_day,
        with_food,
        every_other_day,
        label_image_path
    )
    VALUES (
        p_user_id,
        p_name,
        p_frequency,
        p_notes,
        p_source,
        p_ocr_session_id,
        NULLIF(BTRIM(p_brand), ''),
        NULLIF(BTRIM(p_sku), ''),
        NULLIF(BTRIM(p_batch_number), ''),
        p_time_of_day,
        p_with_food,
        COALESCE(p_every_other_day, false),
        v_session_image
    )
    RETURNING id INTO v_log_id;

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

    IF p_ocr_session_id IS NOT NULL THEN
        UPDATE public.ocr_sessions
           SET status      = 'reviewed',
               reviewed_at = NOW()
         WHERE id = p_ocr_session_id;

        v_ocr_status := 'reviewed';
    END IF;

    v_result := jsonb_build_object(
        'supplement_log_id',  v_log_id::TEXT,
        'nutrient_entry_ids', to_jsonb(v_entry_ids),
        'ocr_session_status', v_ocr_status,
        'limitations',        '[]'::JSONB
    );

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

COMMENT ON FUNCTION public.create_supplement_log_tx(
    UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, JSONB,
    TEXT, TEXT, TEXT, TIME, BOOLEAN, BOOLEAN
) IS
    'Atomic supplement log creation. Called exclusively by /backend-api (service_role). '
    'Handles idempotency, multi-table write, ocr_session transition, and B020 supplement metadata.';

GRANT EXECUTE ON FUNCTION public.create_supplement_log_tx(
    UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, JSONB,
    TEXT, TEXT, TEXT, TIME, BOOLEAN, BOOLEAN
) TO service_role;
REVOKE EXECUTE ON FUNCTION public.create_supplement_log_tx(
    UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, JSONB,
    TEXT, TEXT, TEXT, TIME, BOOLEAN, BOOLEAN
) FROM authenticated, anon;
