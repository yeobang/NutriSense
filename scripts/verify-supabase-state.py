#!/usr/bin/env python3
"""Verify a live Supabase project matches the repo's expected schema + seeds (B002).

Why this exists
---------------
33 migrations have landed in `supabase/migrations/` over the project lifetime.
Each one was pushed to the live DB as it was authored, but the project never
had a single reproducible "is the DB caught up?" check — so a fresh staging /
prod environment, or a colleague's clone, has no easy way to confirm whether
every migration's effect actually made it through. This script is that check.

What it does
------------
Read-only feature checks against the PostgREST API using the service_role key.
Each check probes for the *effect* of a specific migration (a table that was
created, a column that was added, a row that was seeded). If the effect is
present, the migration is considered applied. This is more reliable than
inspecting the migrations bookkeeping table because two DBs with identical
filenames can still diverge if one of them ran a partial migration.

The script does NOT:
    - Run any DDL / mutation
    - Need a direct Postgres connection (PostgREST is enough)
    - Need a `pip install` (stdlib-only)
    - Verify RLS policies — that requires a SQL-level inspection that
      PostgREST can't do cleanly. See `docs/product/supabase-verification.md`
      for the manual SQL snippet to run in Supabase Studio.

Usage
-----
    export SUPABASE_URL="https://<ref>.supabase.co"
    export SUPABASE_SERVICE_ROLE_KEY="..."
    python3 scripts/verify-supabase-state.py
        [--strict]   # exit 1 on any soft-warning too (counts below floor)

Exit codes
----------
    0 — every required check passed
    1 — at least one required check FAILED
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from typing import Any

# ───────────────────────── expected catalog ─────────────────────────
# (table, column?) checks. column=None means the table itself must exist.
# Each row is one defining surface from a migration; if PostgREST returns
# a 200 for `select=<col>&limit=0` the migration's effect is present.

REQUIRED_TABLES: list[tuple[str, str]] = [
    # (table, defining_column) — defining column must be a real column on the
    # table; a 200 confirms both. Pick a column added by the migration that
    # introduced the table so we're checking the migration's effect, not just
    # an empty table.
    ("profiles", "id"),
    ("supplement_logs", "id"),
    ("nutrient_entries", "id"),
    ("ocr_sessions", "id"),
    ("api_idempotency_keys", "idempotency_key"),
    ("supplements_catalog", "id"),
    ("analysis_runs", "id"),
    ("analysis_results", "id"),
    ("ingredient_aliases", "id"),                            # 20260427000100
    ("ai_explanations", "id"),                               # 20260427000200
    ("recent_state_logs", "id"),                             # 20260427000300
    ("consultation_reports", "id"),                          # 20260413000600
    ("wearable_connections", "id"),                          # 20260504000100
    ("wearable_daily_metrics", "id"),                        # 20260504000100
    ("recovery_summaries", "id"),                            # 20260504000100
    ("evidence_cards", "id"),                                # 20260504000200
    ("reviewers", "id"),                                     # 20260504000200
    ("expert_review_queue", "id"),                           # 20260504000200
    ("expert_review_audit", "id"),                           # 20260504000200
    ("ai_assistant_sessions", "id"),                         # 20260504000300
    ("user_consents", "id"),                                 # 20260512000100
    ("profile_audit_log", "id"),                             # 20260512000100
    ("retention_policy", "table_name"),                      # 20260512000200
    ("notification_preferences", "user_id"),                 # 20260513000100
    ("notification_devices", "id"),                          # 20260513000100
    ("supplement_adherence_logs", "id"),                      # 20260513000200
]

# (table, column, migration_id_for_message) — checks for columns added by
# later migrations. A missing column means that specific migration didn't
# land, which is the bug B002 was created to detect.
REQUIRED_COLUMNS: list[tuple[str, str, str]] = [
    ("profiles", "life_stage",                       "20260413000300"),
    ("profiles", "goals",                            "20260413000300"),
    ("profiles", "pregnancy_status",                 "20260421000100"),
    ("profiles", "allergies",                        "20260421000100"),
    ("profiles", "reference_source",                 "20260429000100"),
    ("profiles", "height_cm",                        "20260511000100"),
    ("profiles", "weight_kg",                        "20260511000100"),
    ("profiles", "training_type",                    "20260511000100"),
    ("profiles", "training_frequency_per_week",      "20260511000100"),
    ("profiles", "training_intensity_preference",    "20260511000100"),
    ("supplement_logs", "active",                    "20260413000400"),
    ("supplement_logs", "price_per_serving",         "20260413000400"),
    ("supplement_logs", "brand",                     "20260513000200"),
    ("supplement_logs", "time_of_day",               "20260513000200"),
    ("supplement_logs", "label_image_path",          "20260513000200"),
    ("recovery_summaries", "suggested_evidence_topics", "20260510000100"),
    ("wearable_daily_metrics", "deep_sleep_hours",   "20260509000100"),
    ("wearable_daily_metrics", "rem_sleep_hours",    "20260509000100"),
    ("wearable_daily_metrics", "hr_p50_bpm",         "20260509000100"),
    ("recent_state_logs", "soreness",                "20260504000500"),
    ("recent_state_logs", "low_appetite",            "20260504000500"),
    ("ocr_sessions", "product_type",                 "20260412000100"),
    ("analysis_results", "reason_code",              "20260413000100"),
    ("analysis_results", "interaction_warnings",     "20260413000200"),
    ("analysis_results", "cost_insights",            "20260413000200"),
]

# Seed-count floors. A real check is "row count >= floor"; below floor is a
# soft warning unless --strict is set. These are intentionally conservative
# — they pass the current production state with margin.
SEED_FLOORS: list[tuple[str, int, str]] = [
    ("ingredient_aliases", 1000, "alias coverage (KR/EN/JP/CN)"),
    ("supplements_catalog", 100, "canonical catalog rows"),
    ("evidence_cards",        8, "first-open evidence cards"),
    ("retention_policy",      5, "retention rules (ocr_sessions / ai_explanations / adherence / etc)"),
]


# ───────────────────────── HTTP plumbing ─────────────────────────
def _api_get(url: str, headers: dict[str, str], *, want_count: bool = False
             ) -> tuple[int, str, dict[str, str]]:
    """One PostgREST GET. Returns (status, body, response_headers).

    want_count=True adds Prefer: count=exact and head=true so the response
    carries a Content-Range header we can parse for the row count without
    actually pulling rows.
    """
    h = dict(headers)
    if want_count:
        h["Prefer"] = "count=exact"
    req = urllib.request.Request(url, headers=h, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            return resp.status, resp.read().decode("utf-8", errors="replace"), dict(resp.headers)
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", errors="replace"), dict(e.headers or {})
    except urllib.error.URLError as e:
        return 0, str(e), {}


def _content_range_total(headers: dict[str, str]) -> int | None:
    """Parse PostgREST's Content-Range header for the total row count.

    Returns an int when the format is "<lo>-<hi>/<total>" or "*/<total>",
    None otherwise. PostgREST emits Content-Range only when count=exact
    is requested.
    """
    raw = headers.get("Content-Range") or headers.get("content-range")
    if not raw or "/" not in raw:
        return None
    total = raw.split("/", 1)[1].strip()
    if total in ("", "*"):
        return None
    try:
        return int(total)
    except ValueError:
        return None


# ───────────────────────── checks ─────────────────────────
class CheckReport:
    def __init__(self) -> None:
        self.passed: list[str] = []
        self.failed: list[str] = []
        self.warned: list[str] = []

    def passed_(self, msg: str) -> None:
        self.passed.append(msg)

    def failed_(self, msg: str) -> None:
        self.failed.append(msg)

    def warned_(self, msg: str) -> None:
        self.warned.append(msg)


def check_table(report: CheckReport, base: str, headers: dict[str, str],
                table: str, defining_column: str) -> None:
    url = f"{base}/rest/v1/{table}?select={defining_column}&limit=0"
    status, body, _ = _api_get(url, headers)
    if status == 200:
        report.passed_(f"table {table} ({defining_column} reachable)")
    else:
        report.failed_(f"table {table} → HTTP {status}: {body[:200]}")


def check_column(report: CheckReport, base: str, headers: dict[str, str],
                 table: str, column: str, migration_id: str) -> None:
    url = f"{base}/rest/v1/{table}?select={column}&limit=0"
    status, body, _ = _api_get(url, headers)
    if status == 200:
        report.passed_(f"col {table}.{column} (mig {migration_id})")
    else:
        # 400 from PostgREST when the column doesn't exist — that's the bug.
        report.failed_(f"col {table}.{column} from mig {migration_id} → HTTP {status}: {body[:200]}")


def check_seed_floor(report: CheckReport, base: str, headers: dict[str, str],
                     table: str, floor: int, label: str, *, strict: bool) -> None:
    # `select=*` so we don't have to know each table's PK column name.
    # PostgREST returns 200 when the requested range covers all rows or 206
    # when it's a partial range (count=exact + limit=0 generally returns 206
    # because 0 rows is "less than the total"). Accept both as success.
    url = f"{base}/rest/v1/{table}?select=*&limit=0"
    status, _body, resp_headers = _api_get(url, headers, want_count=True)
    if status not in (200, 206):
        report.failed_(f"seed {table} count probe -> HTTP {status}")
        return
    total = _content_range_total(resp_headers)
    if total is None:
        report.failed_(f"seed {table} no Content-Range header (PostgREST behavior change?)")
        return
    if total >= floor:
        report.passed_(f"seed {table} count={total} (>= floor {floor}, {label})")
    else:
        msg = f"seed {table} count={total} BELOW floor {floor} ({label})"
        if strict:
            report.failed_(msg)
        else:
            report.warned_(msg)


# ───────────────────────── main ─────────────────────────
def main() -> int:
    parser = argparse.ArgumentParser(description="B002 Supabase state verification")
    parser.add_argument("--strict", action="store_true",
                        help="treat seed-floor warnings as failures (exit 1)")
    args = parser.parse_args()

    base = os.environ.get("SUPABASE_URL", "").rstrip("/")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if not base or not key:
        print("error: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set",
              file=sys.stderr)
        return 1

    headers = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Accept": "application/json",
    }

    report = CheckReport()
    # Force stdout to UTF-8 so the script doesn't crash on Windows consoles
    # (cp949 default in KR locales) when we print plain ASCII separators.
    try:
        sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
    except Exception:
        pass
    print(f"verifying {base} ...\n")

    print("== tables (defining-column reachable) ==")
    for t, c in REQUIRED_TABLES:
        check_table(report, base, headers, t, c)
    print(f"  {len(report.passed) + len(report.failed)} table checks ran")

    print("\n== columns added by later migrations ==")
    before = len(report.passed) + len(report.failed)
    for t, c, mig in REQUIRED_COLUMNS:
        check_column(report, base, headers, t, c, mig)
    after = len(report.passed) + len(report.failed)
    print(f"  {after - before} column checks ran")

    print("\n== seed-data floor checks ==")
    for t, floor, label in SEED_FLOORS:
        check_seed_floor(report, base, headers, t, floor, label, strict=args.strict)

    # ── summary ──
    print("\n== SUMMARY ==")
    print(f"  passed: {len(report.passed)}")
    print(f"  warned: {len(report.warned)}")
    print(f"  failed: {len(report.failed)}")

    if report.warned:
        print("\nwarnings (under floor, not failing without --strict):")
        for m in report.warned:
            print(f"  - {m}")
    if report.failed:
        print("\nFAILURES:")
        for m in report.failed:
            print(f"  X {m}")
        return 1

    print("\nall required checks passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
