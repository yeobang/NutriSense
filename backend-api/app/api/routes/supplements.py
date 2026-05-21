"""
POST   /v1/supplements/log          — save a user-confirmed supplement
GET    /v1/supplements/catalog      — list supplement catalog
DELETE /v1/supplements/{log_id}     — delete a supplement log (own rows only)

Route handler — thin layer. All business logic lives in the service layer.

Both endpoints are active. POST /log delegates to
create_supplement_log which executes the create_supplement_log_tx RPC
(migration 20260411000009) for atomic multi-table writes. Live DB
coverage is gated behind tests/test_supplement_rpc_scaffold.py — set
SUPABASE_TEST_URL + SUPABASE_TEST_SERVICE_ROLE_KEY to unskip.
"""

import logging
from typing import Optional

from fastapi import APIRouter, HTTPException, Query, status

from app.core.auth import CurrentUserId
from app.core.errors import internal_error
from app.core.supabase import get_supabase
from app.schemas.catalog import CatalogListResponse
from app.schemas.supplement import SupplementLogRequest, SupplementLogResponse
from app.services.catalog_service import get_catalog
from app.services.supplement_service import create_supplement_log, delete_supplement_log

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/supplements", tags=["supplements"])


@router.get(
    "/catalog",
    response_model=CatalogListResponse,
    status_code=status.HTTP_200_OK,
    summary="List the supplement catalog (name, aliases, timing, tags)",
    responses={
        401: {"description": "Missing or invalid JWT"},
        500: {"description": "Unexpected server error"},
    },
)
async def list_catalog(
    user_id: CurrentUserId,
    category: Optional[str] = Query(
        None,
        description="Filter by category: vitamin | mineral | fatty_acid | etc.",
    ),
    q: Optional[str] = Query(
        None,
        description="Substring search on supplement name.",
        min_length=1,
        max_length=100,
    ),
) -> CatalogListResponse:
    """
    Returns the supplement catalog with enrichment data (timing, tags, duplicate_group).

    Use catalog_id values as the catalog_id field when calling POST /v1/supplements/log.
    All 8 core nutrients from rules/1.0.0.json are always present.

    Optionally filter by category or name substring (q).
    """
    logger.info("GET /v1/supplements/catalog user=%s category=%s q=%s", user_id, category, q)
    try:
        return await get_catalog(get_supabase(), category=category, q=q)
    except Exception:
        raise


@router.post(
    "/log",
    response_model=SupplementLogResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Save a user-confirmed supplement with its nutrient entries",
    responses={
        401: {"description": "Missing or invalid JWT"},
        403: {"description": "ocr_session_id belongs to another user"},
        404: {"description": "ocr_session_id not found"},
        409: {"description": "Idempotency conflict or session already reviewed"},
        422: {"description": "Invalid unit or missing required field"},
    },
)
async def log_supplement(
    body: SupplementLogRequest,
    user_id: CurrentUserId,
) -> SupplementLogResponse:
    """
    Multi-table write: supplement_logs + nutrient_entries + ocr_sessions update.

    idempotency_key is strongly recommended for all calls.
    Without it, the mobile app must debounce to prevent duplicate saves.

    On success: returns 201 with supplement_log_id + nutrient_entry_ids.
    On idempotent replay: returns 201 with the original response (no new rows).
    """
    logger.info(
        "Supplement log: user=%s name=%s source=%s key=%s",
        user_id, body.name, body.source, body.idempotency_key,
    )

    try:
        return await create_supplement_log(
            user_id=user_id,
            request=body,
            supabase=get_supabase(),
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Unexpected error in log_supplement: %s", exc, exc_info=True)
        raise internal_error("DB write failed (transaction rolled back)")


@router.delete(
    "/log/{log_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a supplement log (own rows only)",
    responses={
        401: {"description": "Missing or invalid JWT"},
        403: {"description": "log_id belongs to another user"},
        404: {"description": "log_id not found"},
    },
)
async def remove_supplement_log(
    log_id: str,
    user_id: CurrentUserId,
) -> None:
    logger.info("DELETE /v1/supplements/log/%s user=%s", log_id, user_id)
    try:
        await delete_supplement_log(log_id=log_id, user_id=user_id, supabase=get_supabase())
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Unexpected error in remove_supplement_log: %s", exc, exc_info=True)
        raise internal_error("DB delete failed")
