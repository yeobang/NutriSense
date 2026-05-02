"""
Consultation report service — POST and GET /v1/reports/{analysis_run_id}.

A ConsultationReport is an immutable, export-ready snapshot derived from a
completed analysis_run. It is written once and never updated.

Design decisions:
  1. report_snapshot is assembled here from analysis_results + profile context.
     The snapshot shape matches the documentation in
     supabase/migrations/20260413000600_consultation_reports.sql.

  2. life_stage_at_report is denormalized from profiles at snapshot time.
     It is stored so that the report remains reproducible even if the user
     changes their life_stage later.

  3. POST is idempotent: if a report already exists for the given analysis_run_id,
     return the existing report (409 is NOT raised — the resource already existing
     is the correct outcome; the client gets back the canonical report_id).

  4. share_token is NOT generated here. A future POST /v1/reports/{id}/share
     endpoint will generate and store the token.

  5. The service uses service_role, so it bypasses RLS. User ownership is
     enforced by checking analysis_runs.user_id == jwt_user_id before writing.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone

from supabase import Client

from app.core.errors import forbidden, internal_error, not_found, unprocessable
from app.schemas.report import ConsultationReportResponse, CreateReportResponse

logger = logging.getLogger(__name__)

# Keys included in report_snapshot — must be stable across rules versions.
_SNAPSHOT_VERSION = "1"


async def create_consultation_report(
    analysis_run_id: str,
    user_id: str,
    supabase: Client,
) -> CreateReportResponse:
    """
    Create (or return existing) consultation report for an analysis_run.

    Steps:
      1. Verify analysis_run belongs to user_id.
      2. Verify analysis_run status == 'completed'.
      3. Fetch analysis_result for this run.
      4. Fetch life_stage from profiles.
      5. If report already exists, return its identity (idempotent).
      6. Assemble report_snapshot.
      7. INSERT into consultation_reports.

    Raises:
        404  NOT_FOUND       — analysis_run_id not found
        403  FORBIDDEN       — run belongs to a different user
        422  UNPROCESSABLE   — analysis_run not yet completed
        500  INTERNAL        — DB error
    """
    # Step 1+2: fetch analysis_run
    try:
        run_resp = (
            supabase.table("analysis_runs")
            .select("id, user_id, status, rules_version, completed_at")
            .eq("id", analysis_run_id)
            .single()
            .execute()
        )
    except Exception as exc:
        logger.error(
            "create_report: fetch run=%s error: %s", analysis_run_id, exc
        )
        raise internal_error("Failed to fetch analysis run")

    if not run_resp.data:
        raise not_found("Analysis run")

    run = run_resp.data

    if run["user_id"] != user_id:
        raise forbidden()

    if run["status"] != "completed":
        raise unprocessable(
            "ANALYSIS_NOT_COMPLETED",
            "Cannot generate a report until the analysis run is completed. "
            f"Current status: {run['status']}",
        )

    # Step 3: fetch analysis_result.
    # rules_version lives on analysis_runs, not analysis_results — selecting it
    # here used to crash the query and surface as a 500 "Failed to fetch
    # analysis result" for every report request. Keep the select to columns
    # that actually exist on analysis_results; rules_version is read from `run`.
    try:
        result_resp = (
            supabase.table("analysis_results")
            .select(
                "id, overall_status, summary_counts, summary_display, "
                "classifications, interaction_warnings, cost_insights"
            )
            .eq("analysis_run_id", analysis_run_id)
            .maybe_single()
            .execute()
        )
    except Exception as exc:
        logger.error(
            "create_report: fetch result for run=%s error: %s", analysis_run_id, exc
        )
        raise internal_error("Failed to fetch analysis result")

    if result_resp is None or not result_resp.data:
        raise not_found("Analysis result")

    result_row = result_resp.data

    # Step 4: fetch profile life_stage
    life_stage = "adult"
    try:
        profile_resp = (
            supabase.table("profiles")
            .select("life_stage")
            .eq("id", user_id)
            .single()
            .execute()
        )
        if profile_resp.data:
            life_stage = profile_resp.data.get("life_stage") or "adult"
    except Exception as exc:
        # Non-fatal — report still generates with default life_stage.
        logger.warning(
            "create_report: could not fetch life_stage for user=%s: %s",
            user_id,
            exc,
        )

    # Step 5: idempotency — return existing report if present
    try:
        existing_resp = (
            supabase.table("consultation_reports")
            .select("id, created_at")
            .eq("analysis_run_id", analysis_run_id)
            .execute()
        )
        if existing_resp.data:
            existing = existing_resp.data[0]
            logger.info(
                "create_report: returning existing report=%s for run=%s",
                existing["id"],
                analysis_run_id,
            )
            return CreateReportResponse(
                report_id=existing["id"],
                analysis_run_id=analysis_run_id,
                created_at=str(existing["created_at"]),
            )
    except Exception as exc:
        logger.error(
            "create_report: idempotency check error for run=%s: %s",
            analysis_run_id,
            exc,
        )
        raise internal_error("Failed during report idempotency check")

    # Step 6: assemble report_snapshot
    rules_version = result_row.get("rules_version") or run.get("rules_version") or "1.0.0"
    snapshot: dict = {
        "snapshot_version": _SNAPSHOT_VERSION,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "rules_version": rules_version,
        "life_stage": life_stage,
        "overall_status": result_row["overall_status"],
        "summary_counts": result_row.get("summary_counts") or {},
        "summary_display": result_row.get("summary_display") or {},
        "classifications": result_row.get("classifications") or [],
        "interaction_warnings": result_row.get("interaction_warnings") or [],
        "cost_insights": result_row.get("cost_insights") or [],
        # key_findings and discussion_points are i18n keys for clinician handoff.
        # Generation is deferred — engine does not yet emit these.
        "key_findings": [],
        "discussion_points": [],
    }

    # Step 7: insert report
    insert_payload = {
        "analysis_run_id": analysis_run_id,
        "user_id": user_id,
        "report_snapshot": snapshot,
        "life_stage_at_report": life_stage,
    }

    # supabase-py: .insert().select().single() is invalid (the post-insert
    # builder has no .select). Plain .insert().execute() already returns the
    # inserted row(s) by default, so we can just take data[0].
    try:
        insert_resp = (
            supabase.table("consultation_reports")
            .insert(insert_payload)
            .execute()
        )
    except Exception as exc:
        logger.error(
            "create_report: INSERT error for run=%s: %s", analysis_run_id, exc
        )
        raise internal_error("Failed to create consultation report")

    if not insert_resp.data:
        raise internal_error("Consultation report insert returned no data")

    created = insert_resp.data[0] if isinstance(insert_resp.data, list) else insert_resp.data
    logger.info(
        "create_report: created report=%s for run=%s user=%s",
        created["id"],
        analysis_run_id,
        user_id,
    )

    return CreateReportResponse(
        report_id=created["id"],
        analysis_run_id=analysis_run_id,
        created_at=str(created["created_at"]),
    )


async def get_consultation_report(
    analysis_run_id: str,
    user_id: str,
    supabase: Client,
) -> ConsultationReportResponse:
    """
    Fetch an existing consultation report by analysis_run_id.

    Raises:
        404  NOT_FOUND  — no report exists for this analysis_run_id
        403  FORBIDDEN  — report belongs to a different user
        500  INTERNAL   — DB error
    """
    try:
        resp = (
            supabase.table("consultation_reports")
            .select(
                "id, analysis_run_id, user_id, report_snapshot, "
                "life_stage_at_report, share_token, share_token_expires_at, "
                "created_at"
            )
            .eq("analysis_run_id", analysis_run_id)
            .execute()
        )
    except Exception as exc:
        logger.error(
            "get_report: DB error for run=%s: %s", analysis_run_id, exc
        )
        raise internal_error("Failed to fetch consultation report")

    if not resp.data:
        raise not_found("Consultation report")

    row = resp.data[0]

    if row["user_id"] != user_id:
        raise forbidden()

    return ConsultationReportResponse(
        report_id=row["id"],
        analysis_run_id=row["analysis_run_id"],
        life_stage_at_report=row.get("life_stage_at_report"),
        report_snapshot=row.get("report_snapshot") or {},
        share_token=row.get("share_token"),
        share_token_expires_at=(
            str(row["share_token_expires_at"])
            if row.get("share_token_expires_at")
            else None
        ),
        created_at=str(row["created_at"]),
    )
