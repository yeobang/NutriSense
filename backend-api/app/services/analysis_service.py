"""
Analysis service — create_analysis_run, get_analysis_result.

PROVISIONAL — analysis engine is functional but rules/1.0.0.json is a
bootstrap ruleset. See _meta.status in that file for caveats.

Architecture (MVP synchronous implementation):
  POST /v1/analysis/run calls create_analysis_run which:
    1. Fetches the user's supplement_logs + nutrient_entries
    2. Validates at least one entry exists
    3. Runs product classification gate: only supplements are analyzed
    4. Runs classify_nutrients() against rules/1.0.0.json
    5. Persists results to analysis_runs + analysis_results
    6. Returns {analysis_run_id, status:'completed'} immediately

  GET /v1/analysis/{id} calls get_analysis_result which:
    1. Fetches the run row and checks ownership
    2. If completed, joins the analysis_results row and returns full detail

Gating rule (product classification):
  Supplement logs that scanned a non-supplement product (product_type !=
  'supplement') are excluded from analysis. If all logs are excluded, the
  response carries:
    overall_status = "not_applicable"
    reason_code    = "UNSUPPORTED_PRODUCT_TYPE"

Not implemented in this pass:
  - Conditions/medications threshold adjustments
  - Equivalence map for duplicate detection
  - Async background processing (MVP is synchronous)
  - Retry logic for transient Supabase errors
"""

from __future__ import annotations

import logging
import uuid
from datetime import date, datetime, timezone
from typing import Any, Optional

from fastapi import HTTPException, status
from supabase import Client

from app.analysis.engine import classify_nutrients
from app.core.errors import forbidden, internal_error, not_found, unprocessable
from app.models.classification import ProductType
from app.schemas.analysis import (
    AnalysisPreviewResponse,
    AnalysisResult,
    AnalysisRunCreateResponse,
    AnalysisRunDetail,
    ClassificationItem,
    CostInsight,
    InteractionWarning,
    SummaryCounts,
    SummaryDisplay,
)
from app.services.product_classifier import classify_product

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

_NOT_APPLICABLE_DISPLAY = SummaryDisplay(
    headline_key="analysis_not_supported_for_product_type",
    body_key="analysis.summary.not_applicable.body",
    body_params={},
)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _parse_iso_date(value: Any) -> date | None:
    if not value:
        return None
    if isinstance(value, date) and not isinstance(value, datetime):
        return value
    try:
        return date.fromisoformat(str(value))
    except ValueError:
        return None


def _derive_age(date_of_birth: Any, today: date | None = None) -> int | None:
    dob = _parse_iso_date(date_of_birth)
    if dob is None:
        return None
    today = today or datetime.now(timezone.utc).date()
    age = today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))
    return age if 0 <= age <= 130 else None


def _age_band_for_age(age: int | None) -> str | None:
    if age is None:
        return None
    if age < 13:
        return "child"
    if age < 18:
        return "teen"
    if age >= 65:
        return "senior"
    return "adult"


def _build_profile_context(row: dict | None, today: date | None = None) -> dict | None:
    if not row:
        return None

    age = _derive_age(row.get("date_of_birth"), today=today)
    gender = row.get("gender")
    sex = gender if gender in {"male", "female"} else None

    context = {
        "life_stage": row.get("life_stage"),
        "pregnancy_status": row.get("pregnancy_status"),
        "reference_source": row.get("reference_source"),
        "date_of_birth": row.get("date_of_birth"),
        "gender": gender,
        "age": age,
        "age_band": _age_band_for_age(age),
        "sex": sex,
    }
    return {k: v for k, v in context.items() if v is not None}


def _fetch_supplement_logs(supabase: Client, user_id: str) -> list[dict]:
    """
    Fetch supplement_logs + nutrient_entries for the user.
    Returns a flat list — each nutrient_entry dict includes its parent
    supplement_log's name and source.
    """
    result = (
        supabase.table("supplement_logs")
        .select("id, name, source, nutrient_entries(id, name, quantity, unit, catalog_id)")
        .eq("user_id", user_id)
        .order("created_at", desc=True)
        .execute()
    )
    return result.data or []


def _fetch_profile_context(supabase: Client, user_id: str) -> dict | None:
    """
    Fetch demographic context for the analysis engine. Returns None when the
    profile row is missing (engine defaults to adult life_stage and kdca).
    """
    try:
        resp = (
            supabase.table("profiles")
            .select("life_stage, pregnancy_status, reference_source, date_of_birth, gender")
            .eq("id", user_id)
            .maybe_single()
            .execute()
        )
    except Exception as exc:
        logger.warning("profile fetch failed for user=%s: %s", user_id, exc)
        return None
    return _build_profile_context(resp.data)


def _gate_logs_by_product_type(logs: list[dict]) -> tuple[list[dict], list[dict]]:
    """
    Classify each log's first available text and separate supplement vs non-supplement logs.

    For logs without an OCR source, we use the supplement name as fallback text.
    Returns (supplement_entries, excluded_entries).
    """
    supplement_entries: list[dict] = []
    excluded_entries: list[dict] = []

    for log in logs:
        # Use supplement name as classification signal when no raw_text is available.
        # Full integration: pass the ocr_session's raw_text here.
        signal_text = log.get("name", "")
        classification = classify_product(signal_text)

        for entry in log.get("nutrient_entries", []):
            entry_with_meta = {
                **entry,
                "nutrient_entry_id": entry.get("id"),
                "supplement_name": log.get("name"),
            }
            if classification.product_type == ProductType.supplement:
                supplement_entries.append(entry_with_meta)
            else:
                excluded_entries.append(entry_with_meta)

    return supplement_entries, excluded_entries


def _build_not_applicable_result(result_id: str, product_type: str) -> AnalysisResult:
    return AnalysisResult(
        analysis_result_id=result_id,
        overall_status="incomplete",  # closest valid literal; maps to "not_applicable" in display
        summary_counts=SummaryCounts(),
        summary_display=SummaryDisplay(
            headline_key="analysis_not_supported_for_product_type",
            body_key="analysis.summary.not_applicable.body",
            body_params={"product_type": product_type},
        ),
        classifications=[],
    )


# ---------------------------------------------------------------------------
# Public service functions
# ---------------------------------------------------------------------------


async def create_analysis_run(
    *,
    user_id: str,
    supabase: Client,
    rules_version: str,
) -> AnalysisRunCreateResponse:
    """
    Trigger and complete a synchronous analysis run.

    Returns immediately with status='completed' (MVP: synchronous).
    """
    logger.info("create_analysis_run: user=%s rules=%s", user_id, rules_version)

    # Step 1: Fetch logs + entries
    logs = _fetch_supplement_logs(supabase, user_id)
    all_entries = [e for log in logs for e in log.get("nutrient_entries", [])]

    if not all_entries:
        raise unprocessable(
            "NO_SUPPLEMENT_LOGS",
            "No nutrient entries found. Scan and confirm at least one supplement label first.",
        )

    # Step 2: Gate by product type — only supplement entries get analyzed
    supplement_entries, excluded_entries = _gate_logs_by_product_type(logs)

    # Step 3: Run analysis (or gate)
    run_id = str(uuid.uuid4())
    result_id = str(uuid.uuid4())
    now = _now_iso()

    interaction_warnings: list[InteractionWarning] = []
    cost_insights: list[CostInsight] = []

    if not supplement_entries:
        # All logs were non-supplement — return not_applicable
        logger.info(
            "create_analysis_run: user=%s all %d entries excluded by product type gate",
            user_id,
            len(all_entries),
        )
        overall_status = "incomplete"
        classifications: list[ClassificationItem] = []
        summary_counts = SummaryCounts()
        summary_display = SummaryDisplay(
            headline_key="analysis_not_supported_for_product_type",
            body_key="analysis.summary.not_applicable.body",
            body_params={"excluded_count": len(excluded_entries)},
        )
        reason_code = "UNSUPPORTED_PRODUCT_TYPE"
    else:
        # Run deterministic classification with profile-aware thresholds
        profile_context = _fetch_profile_context(supabase, user_id)
        (
            classifications,
            summary_counts,
            summary_display,
            overall_status,
            interaction_warnings,
            cost_insights,
        ) = classify_nutrients(supplement_entries, rules_version, profile_context)
        reason_code = None

    # Step 4: Persist analysis_runs row
    run_payload: dict[str, Any] = {
        "id": run_id,
        "user_id": user_id,
        "status": "completed",
        "rules_version": rules_version,
        "created_at": now,
        "completed_at": now,
        "input_snapshot": {
            "supplement_entry_count": len(supplement_entries),
            "excluded_entry_count": len(excluded_entries),
            "log_count": len(logs),
        },
    }
    try:
        supabase.table("analysis_runs").insert(run_payload).execute()
    except Exception as exc:
        logger.error("analysis_runs insert failed: %s", exc, exc_info=True)
        raise internal_error("Failed to persist analysis run")

    # Step 5: Persist analysis_results row
    result_payload: dict[str, Any] = {
        "id": result_id,
        "analysis_run_id": run_id,
        "user_id": user_id,
        "overall_status": overall_status,
        "summary_counts": summary_counts.model_dump(),
        "summary_display": summary_display.model_dump(),
        "classifications": [c.model_dump() for c in classifications],
        "interaction_warnings": [w.model_dump() for w in interaction_warnings],
        "cost_insights": [ci.model_dump() for ci in cost_insights],
        "reason_code": reason_code,
        "created_at": now,
    }
    try:
        supabase.table("analysis_results").insert(result_payload).execute()
    except Exception as exc:
        logger.error("analysis_results insert failed: %s", exc, exc_info=True)
        raise internal_error("Failed to persist analysis results")

    logger.info(
        "create_analysis_run: user=%s run=%s status=%s overall=%s "
        "reduce=%d keep=%d consider=%d unclassified=%d",
        user_id,
        run_id,
        "completed",
        overall_status,
        summary_counts.reduce,
        summary_counts.keep,
        summary_counts.consider_adding,
        summary_counts.unclassified,
    )

    return AnalysisRunCreateResponse(analysis_run_id=run_id, status="pending")


async def get_analysis_result(
    *,
    run_id: str,
    user_id: str,
    supabase: Client,
) -> AnalysisRunDetail:
    """
    Fetch the status and result of a completed analysis run.
    """
    logger.info("get_analysis_result: run=%s user=%s", run_id, user_id)

    # Fetch run row
    result = (
        supabase.table("analysis_runs")
        .select("*")
        .eq("id", run_id)
        .maybe_single()
        .execute()
    )
    run = result.data
    if run is None:
        raise not_found("Analysis run")

    if run["user_id"] != user_id:
        raise forbidden()

    run_status = run["status"]

    # For pending/failed runs, return without result
    if run_status != "completed":
        return AnalysisRunDetail(
            analysis_run_id=run_id,
            status=run_status,
            created_at=run["created_at"],
            completed_at=run.get("completed_at"),
            rules_version=run.get("rules_version"),
            result=None,
            error_message=run.get("error_message"),
        )

    # Fetch result row
    res_result = (
        supabase.table("analysis_results")
        .select("*")
        .eq("analysis_run_id", run_id)
        .maybe_single()
        .execute()
    )
    res_row = res_result.data
    if res_row is None:
        logger.error("completed run %s has no analysis_results row", run_id)
        raise internal_error("Analysis result data missing")

    analysis_result = AnalysisResult(
        analysis_result_id=res_row["id"],
        overall_status=res_row["overall_status"],
        summary_counts=SummaryCounts(**res_row["summary_counts"]),
        summary_display=SummaryDisplay(**res_row["summary_display"]),
        classifications=[ClassificationItem(**c) for c in res_row.get("classifications", [])],
        interaction_warnings=[InteractionWarning(**w) for w in res_row.get("interaction_warnings", [])],
        cost_insights=[CostInsight(**ci) for ci in res_row.get("cost_insights", [])],
    )

    return AnalysisRunDetail(
        analysis_run_id=run_id,
        status="completed",
        created_at=run["created_at"],
        completed_at=run.get("completed_at"),
        rules_version=run.get("rules_version"),
        result=analysis_result,
        error_message=None,
    )


async def preview_analysis(
    *,
    candidate_ingredients: list[dict],
    user_id: str,
    supabase: Client,
    rules_version: str,
) -> AnalysisPreviewResponse:
    """
    Run deterministic analysis on a candidate product merged with the user's
    existing supplement stack. Does NOT persist any rows.

    Used by POST /v1/analysis/preview before the user confirms saving.
    """
    logger.info("preview_analysis: user=%s candidate_count=%d", user_id, len(candidate_ingredients))

    # Fetch existing stack and apply product-type gate
    logs = _fetch_supplement_logs(supabase, user_id)
    supplement_entries, _ = _gate_logs_by_product_type(logs)

    # Build candidate entries with stable IDs so mobile can filter them
    candidate_ids: list[str] = []
    candidate_entries: list[dict] = []
    for i, ci in enumerate(candidate_ingredients):
        entry_id = f"candidate_{i}"
        candidate_ids.append(entry_id)
        candidate_entries.append({
            "nutrient_entry_id": entry_id,
            "name": ci.get("name", ""),
            "quantity": ci.get("quantity"),
            "unit": ci.get("unit") or "mg",
            "catalog_id": None,
        })

    all_entries = supplement_entries + candidate_entries

    if not all_entries:
        return AnalysisPreviewResponse(
            overall_status="incomplete",
            summary_counts=SummaryCounts(),
            summary_display=SummaryDisplay(
                headline_key="analysis.summary.incomplete",
                body_key="analysis.summary.incomplete.body",
                body_params={},
            ),
            classifications=[],
            candidate_nutrient_ids=candidate_ids,
        )

    profile_context = _fetch_profile_context(supabase, user_id)
    (
        classifications,
        summary_counts,
        summary_display,
        overall_status,
        interaction_warnings,
        cost_insights,
    ) = classify_nutrients(all_entries, rules_version, profile_context)

    logger.info(
        "preview_analysis: user=%s overall=%s reduce=%d keep=%d consider=%d unclassified=%d",
        user_id,
        overall_status,
        summary_counts.reduce,
        summary_counts.keep,
        summary_counts.consider_adding,
        summary_counts.unclassified,
    )

    return AnalysisPreviewResponse(
        overall_status=overall_status,
        summary_counts=summary_counts,
        summary_display=summary_display,
        classifications=classifications,
        candidate_nutrient_ids=candidate_ids,
        interaction_warnings=interaction_warnings,
        cost_insights=cost_insights,
    )
