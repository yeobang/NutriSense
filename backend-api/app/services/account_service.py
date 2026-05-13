"""
Account lifecycle service — data export + account deletion.

Closes B015 (regulatory compliance). PIPA (개인정보 보호법) and GDPR both
require right-to-erasure + portable export. Our DB cascade rule
(auth.users ON DELETE CASCADE → profiles → every user-owned table)
already does the heavy lifting; this module wraps it in a service-role
call so the route layer stays thin.

Tables collected for export — every user-owned row visible to the user:
  - profiles                (1 row)
  - supplement_logs         (many)
  - supplement_adherence_logs (many)
  - nutrient_entries        (many, joined via supplement_log_id)
  - wearable_daily_metrics  (many — multi-year wearable history)
  - recovery_summaries      (many)
  - recent_state_logs       (many)
  - ai_explanations         (many)
  - ai_assistant_sessions   (many)
  - ocr_sessions            (many)
  - consultation_reports    (many)
  - analysis_runs           (many)
  - analysis_results        (many, joined via analysis_run_id)
  - wearable_connections    (many)

We do NOT include: api_idempotency_keys (operational metadata, no value
to a user), evidence_cards (shared content, not user-owned), reviewers,
expert_review_queue/audit (internal).
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

from supabase import Client

logger = logging.getLogger(__name__)


# Order matters: profile first (singular), then per-user history tables.
# Each entry is (table_name, user_id_column). All RLS-bypassed via the
# service-role client passed in by the caller.
_EXPORT_TABLES: list[tuple[str, str]] = [
    ("profiles", "id"),
    ("supplement_logs", "user_id"),
    ("supplement_adherence_logs", "user_id"),
    ("wearable_connections", "user_id"),
    ("wearable_daily_metrics", "user_id"),
    ("recovery_summaries", "user_id"),
    ("recent_state_logs", "user_id"),
    ("ai_explanations", "user_id"),
    ("ai_assistant_sessions", "user_id"),
    ("ocr_sessions", "user_id"),
    ("consultation_reports", "user_id"),
    ("analysis_runs", "user_id"),
]


def export_account_data(*, user_id: str, supabase: Client) -> dict[str, Any]:
    """
    Build a portable JSON snapshot of every user-owned row for the given user.

    Shape:
        {
          "exported_at": "2026-05-12T...",
          "schema_version": 1,
          "user_id": "<uuid>",
          "tables": {
            "profiles": [...],
            "supplement_logs": [...],
            "nutrient_entries": [...],
            ...
          }
        }

    Nutrient entries are fetched by joining on the user's supplement_logs;
    analysis_results similarly via analysis_runs. No FKs are followed past
    those two — RLS-isolated tables already filter by user_id directly.

    Defensive on each table — a missing table or unexpected error returns
    an empty list for that table and a warning, never aborts the whole
    export. The user always receives SOMETHING, even if part of the data
    is unrecoverable.
    """
    out: dict[str, list[dict[str, Any]]] = {}

    for table, user_col in _EXPORT_TABLES:
        try:
            resp = supabase.table(table).select("*").eq(user_col, user_id).execute()
            out[table] = list(resp.data or [])
        except Exception as exc:  # noqa: BLE001 — defensive logging
            logger.warning(
                "account export: skipped table=%s user=%s err=%s",
                table, user_id, exc,
            )
            out[table] = []

    # Two child tables joined on parents fetched above. Avoid a full table
    # scan when the user has zero logs / runs — PostgREST .in_() rejects
    # empty lists.
    log_ids = [row["id"] for row in out.get("supplement_logs", []) if "id" in row]
    if log_ids:
        try:
            resp = (
                supabase.table("nutrient_entries")
                .select("*")
                .in_("supplement_log_id", log_ids)
                .execute()
            )
            out["nutrient_entries"] = list(resp.data or [])
        except Exception as exc:  # noqa: BLE001
            logger.warning("account export: nutrient_entries skipped err=%s", exc)
            out["nutrient_entries"] = []
    else:
        out["nutrient_entries"] = []

    run_ids = [row["id"] for row in out.get("analysis_runs", []) if "id" in row]
    if run_ids:
        try:
            resp = (
                supabase.table("analysis_results")
                .select("*")
                .in_("analysis_run_id", run_ids)
                .execute()
            )
            out["analysis_results"] = list(resp.data or [])
        except Exception as exc:  # noqa: BLE001
            logger.warning("account export: analysis_results skipped err=%s", exc)
            out["analysis_results"] = []
    else:
        out["analysis_results"] = []

    total_rows = sum(len(v) for v in out.values())
    logger.info(
        "account export: user=%s rows=%d tables=%d",
        user_id, total_rows, len(out),
    )

    return {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "schema_version": 1,
        "user_id": user_id,
        "tables": out,
    }


def delete_account(*, user_id: str, supabase: Client) -> None:
    """
    Hard-delete the user from auth.users. The DB's ON DELETE CASCADE chain
    (auth.users → profiles → every user-owned table) removes every row this
    user owns. The supabase-py admin API is the only path that bypasses RLS
    on auth.users.

    The caller MUST have already verified the JWT belongs to user_id — we
    do not double-check here.

    Raises whatever supabase-py raises on auth admin failure. The route
    layer maps that to a 500.
    """
    logger.info("account delete: user=%s", user_id)
    # supabase-py >=2 exposes auth.admin.delete_user; older releases used
    # auth.admin.delete_user. Both accept the user_id string.
    supabase.auth.admin.delete_user(user_id)
    logger.info("account delete: completed user=%s (cascade chain cleared user-owned tables)", user_id)
