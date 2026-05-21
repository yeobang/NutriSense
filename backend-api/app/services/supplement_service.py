"""
Supplement log service — create_supplement_log.

Implements POST /v1/supplements/log via a single Supabase RPC call
(public.create_supplement_log_tx) that performs the multi-table write
atomically inside one Postgres transaction.

WHY RPC:
  supabase-py's REST client does not support multi-statement transactions.
  The RPC function (migration 20260411000009) bundles all five steps
  (idempotency check, supplement_logs insert, nutrient_entries inserts,
  ocr_sessions update, idempotency record) into one DB transaction so that
  partial failures are impossible.

REQUEST HASHING:
  The canonical hash is SHA-256 (hex) of the request body with:
    - idempotency_key excluded (it's the lookup key, not part of payload)
    - nutrient_entries sorted by (name, quantity, unit) — order-independent
    - All keys sorted via json.dumps(sort_keys=True)
  This means re-ordering nutrient entries does not trigger IDEMPOTENCY_CONFLICT.

ERROR MAPPING (from Postgres RAISE EXCEPTION messages):
  'IDEMPOTENCY_CONFLICT'    → 409 IDEMPOTENCY_CONFLICT
  'SESSION_NOT_FOUND'       → 404 SESSION_NOT_FOUND
  'SESSION_FORBIDDEN'       → 403 FORBIDDEN
  'SESSION_ALREADY_REVIEWED'→ 409 SESSION_ALREADY_REVIEWED

Reference: docs/product/api-contracts.md — POST /v1/supplements/log
Migration:  supabase/migrations/20260411000009_supplement_log_rpc.sql
"""

from __future__ import annotations

import hashlib
import json
import logging

from fastapi import HTTPException, status
from supabase import Client

from app.core.errors import forbidden, internal_error, not_found
from app.schemas.supplement import SupplementLogRequest, SupplementLogResponse

logger = logging.getLogger(__name__)

# Endpoint identifier stored in api_idempotency_keys.endpoint.
# Must match exactly what is used in the migration.
_ENDPOINT = "POST /v1/supplements/log"


def compute_request_hash(request: SupplementLogRequest) -> str:
    """
    Return a SHA-256 hex digest of the canonical request body.

    Canonicalization rules:
    1. Exclude idempotency_key — it is the lookup key, not part of the payload.
    2. Sort nutrient_entries by (name, quantity, unit) so that re-ordering
       the same entries does not produce a different hash (order-independent).
    3. Serialize with sort_keys=True so field ordering is deterministic.

    The hash is stored in api_idempotency_keys.request_hash to detect
    IDEMPOTENCY_CONFLICT (same key, different payload).
    """
    # Build a canonical dict, excluding idempotency_key.
    entries = sorted(
        [
            {
                "name": e.name,
                "quantity": e.quantity,
                "unit": e.unit,
                "catalog_id": e.catalog_id,
                "match_confidence": e.match_confidence,
                "source_text": e.source_text,
            }
            for e in request.nutrient_entries
        ],
        # Sort by (name, quantity, unit) for order-independence.
        key=lambda e: (e["name"], e["quantity"] or 0, e["unit"]),
    )

    canonical = {
        "ocr_session_id": request.ocr_session_id,
        "name": request.name,
        "frequency": request.frequency,
        "brand": request.brand,
        "sku": request.sku,
        "batch_number": request.batch_number,
        "time_of_day": request.time_of_day,
        "with_food": request.with_food,
        "every_other_day": request.every_other_day,
        "notes": request.notes,
        "source": request.source,
        "nutrient_entries": entries,
    }

    payload = json.dumps(canonical, sort_keys=True, default=str)
    return hashlib.sha256(payload.encode()).hexdigest()


def _map_rpc_error(error_msg: str) -> HTTPException:
    """
    Map a Postgres RAISE EXCEPTION message to the correct HTTP error.

    The RPC raises named exceptions (e.g. 'IDEMPOTENCY_CONFLICT'). PostgREST
    propagates the message in the error response body. supabase-py includes
    it in the exception's string representation.
    """
    if "IDEMPOTENCY_CONFLICT" in error_msg:
        return HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "error": {
                    "code": "IDEMPOTENCY_CONFLICT",
                    "message": (
                        "idempotency_key was already used with a different request body. "
                        "Use a new idempotency_key for a new save action."
                    ),
                    "details": {},
                }
            },
        )
    if "SESSION_NOT_FOUND" in error_msg:
        return not_found("OCR session")
    if "SESSION_FORBIDDEN" in error_msg:
        return forbidden()
    if "SESSION_ALREADY_REVIEWED" in error_msg:
        return HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "error": {
                    "code": "SESSION_ALREADY_REVIEWED",
                    "message": "OCR session has already been confirmed and cannot be re-confirmed.",
                    "details": {},
                }
            },
        )
    return None  # caller handles unknown errors


async def create_supplement_log(
    *,
    user_id: str,
    request: SupplementLogRequest,
    supabase: Client,
) -> SupplementLogResponse:
    """
    Coordinate the supplement log creation via the create_supplement_log_tx RPC.

    The RPC runs all five steps atomically:
      1. Advisory lock on (user_id, idempotency_key) — race safety
      2. Idempotency check / replay / conflict detection
      3. OCR session ownership and status validation
      4. INSERT supplement_logs
      5. INSERT nutrient_entries × N
      6. UPDATE ocr_sessions → 'reviewed'
      7. INSERT api_idempotency_keys
      8. Return JSONB response

    Args:
        user_id:  authenticated user's UUID (from JWT sub claim)
        request:  validated request body
        supabase: service_role client (bypasses RLS)

    Returns:
        SupplementLogResponse — same shape on first call and on idempotent replay

    Raises:
        HTTPException 409 IDEMPOTENCY_CONFLICT   — same key, different payload
        HTTPException 409 SESSION_ALREADY_REVIEWED
        HTTPException 403 FORBIDDEN              — session belongs to another user
        HTTPException 404 SESSION_NOT_FOUND
        HTTPException 500 INTERNAL_ERROR         — unexpected DB failure
    """
    request_hash = compute_request_hash(request)

    logger.info(
        "supplement log: user=%s name=%r key=%s hash=%s...",
        user_id,
        request.name,
        request.idempotency_key,
        request_hash[:8],
    )

    # Build nutrient entry dicts for the RPC (model_dump serializes None correctly).
    nutrient_entries_payload = [
        e.model_dump() for e in request.nutrient_entries
    ]

    try:
        result = supabase.rpc(
            "create_supplement_log_tx",
            {
                "p_user_id": user_id,
                "p_idempotency_key": request.idempotency_key,
                "p_request_hash": request_hash,
                "p_name": request.name,
                "p_frequency": request.frequency,
                "p_notes": request.notes,
                "p_source": request.source,
                "p_ocr_session_id": request.ocr_session_id,
                "p_nutrient_entries": nutrient_entries_payload,
                "p_brand": request.brand,
                "p_sku": request.sku,
                "p_batch_number": request.batch_number,
                "p_time_of_day": request.time_of_day,
                "p_with_food": request.with_food,
                "p_every_other_day": request.every_other_day,
            },
        ).execute()
    except HTTPException:
        raise
    except Exception as exc:
        error_msg = str(exc)
        mapped = _map_rpc_error(error_msg)
        if mapped is not None:
            raise mapped
        logger.error(
            "create_supplement_log_tx failed: user=%s error=%s",
            user_id,
            exc,
            exc_info=True,
        )
        raise internal_error("DB write failed (transaction rolled back)")

    data = result.data
    if not data or not isinstance(data, dict):
        logger.error(
            "create_supplement_log_tx returned unexpected data: %r", data
        )
        raise internal_error("DB write failed (transaction rolled back)")

    return SupplementLogResponse(
        supplement_log_id=data["supplement_log_id"],
        nutrient_entry_ids=data["nutrient_entry_ids"],
        ocr_session_status=data.get("ocr_session_status"),
        limitations=data.get("limitations", []),
    )



async def delete_supplement_log(log_id: str, user_id: str, supabase: Client) -> None:
    """
    Delete supplement_logs row by id. RLS (user_id = auth.uid()) enforces
    ownership at the DB layer; we do an explicit ownership check first to
    return a clean 403/404 rather than a silent no-op.
    nutrient_entries are cascade-deleted by the FK constraint.
    """
    check = (
        supabase.from_("supplement_logs")
        .select("id, user_id")
        .eq("id", log_id)
        .maybe_single()
        .execute()
    )
    if not check.data:
        from app.core.errors import not_found
        raise not_found("supplement_log", log_id)
    if check.data["user_id"] != user_id:
        from app.core.errors import forbidden
        raise forbidden("supplement_log", log_id)

    supabase.from_("supplement_logs").delete().eq("id", log_id).execute()
    logger.info("Deleted supplement_log id=%s user=%s", log_id, user_id)
