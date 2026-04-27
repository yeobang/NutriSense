"""
Consultation report schemas — POST /v1/reports/{analysis_run_id}
                              GET  /v1/reports/{analysis_run_id}

A ConsultationReport is an immutable, export-ready snapshot derived from a
completed analysis_run. It is written once and never updated.

The report_snapshot shape is documented in:
  supabase/migrations/20260413000600_consultation_reports.sql
"""

from __future__ import annotations

from pydantic import BaseModel, Field


class CreateReportResponse(BaseModel):
    """
    POST /v1/reports/{analysis_run_id} — 201 Created.

    Returns the new report's identity so the client can immediately fetch it
    via GET /v1/reports/{analysis_run_id}.
    """

    report_id: str = Field(description="consultation_reports.id (UUID)")
    analysis_run_id: str = Field(description="The analysis_run this report was derived from")
    created_at: str = Field(description="ISO 8601 creation timestamp")


class ConsultationReportResponse(BaseModel):
    """
    GET /v1/reports/{analysis_run_id} — 200 OK.

    report_snapshot contains the complete formatted report.
    The mobile app should render from report_snapshot, not re-derive from
    the underlying analysis_result, since the report is a point-in-time freeze.

    share_token is null until the user explicitly requests a shareable link.
    share_token_expires_at is null when share_token is null.
    """

    report_id: str = Field(description="consultation_reports.id (UUID)")
    analysis_run_id: str = Field(description="The analysis_run this report was derived from")
    life_stage_at_report: str | None = Field(
        None,
        description=(
            "Life-stage at time of report generation. "
            "Denormalized from profiles — stored for reproducibility."
        ),
    )
    report_snapshot: dict = Field(
        description=(
            "Complete formatted report as JSONB. "
            "All strings are i18n keys or safe metadata — no raw health advice text."
        )
    )
    share_token: str | None = Field(
        None,
        description=(
            "Opaque token for shareable links. "
            "Null until the user explicitly requests a share link."
        ),
    )
    share_token_expires_at: str | None = Field(
        None,
        description="ISO 8601 expiry for share_token. Null when share_token is null.",
    )
    created_at: str
