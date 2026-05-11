#!/usr/bin/env python3
"""Seed `wearable_daily_metrics` for a demo user from an export.xml dump.

Workflow
--------
    1. Run `analyze-apple-health-export.py --full FULL.json` against the user's
       real export.xml (produces the multi-year rollup dump).
    2. Run this script against the same FULL.json to upsert one row per day
       into Supabase. Uses the service_role key, so RLS is bypassed by design
       — this is a dev tool, NEVER expose the service_role key in production.

Why this exists
---------------
The 28-day fixture (`apple-health-export-28d.json`) drives our jest + pytest
e2e. But for staging / load / multi-year analyzer validation we want the FULL
~2,500 days of real biometrics in a real Postgres so the recovery analyzer
gets exercised against actual distributions, not synthetic ones.

Auth
----
Service_role key is required because the dev tool inserts on behalf of a
specific user_id that the caller chooses. RLS would block this from a normal
JWT. The key is never logged.

Idempotency
-----------
Upsert with `Prefer: resolution=merge-duplicates` on
`(user_id, source, metric_date)`. Re-running this script overwrites the same
user's rollups instead of duplicating them.

Usage
-----
    export SUPABASE_URL="https://<ref>.supabase.co"
    export SUPABASE_SERVICE_ROLE_KEY="..."
    python3 scripts/seed-wearable-from-export.py \\
        nutriSenseApp/__tests__/fixtures/apple-health-export-FULL.json \\
        --user-id 00000000-0000-0000-0000-000000000001 \\
        [--source apple_health] \\
        [--batch-size 200] \\
        [--dry-run] \\
        [--truncate-existing]

DB CHECK constraint requires source IN
    ('apple_health', 'apple_health_export_xml', 'garmin')
(see migration 20260510000300_wearable_garmin_source.sql). Default is
'apple_health_export_xml' to make the provenance honest.

The script is stdlib-only (urllib + json) so it runs anywhere Python 3.9+
runs without `pip install` — important for production / CI environments
that lock dependencies.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from typing import Any


def _read_full_json(path: str) -> dict[str, Any]:
    with open(path, "r", encoding="utf-8") as f:
        data = json.load(f)
    if not isinstance(data, dict) or "rollups" not in data:
        raise SystemExit(f"{path}: not a valid full-export JSON (no .rollups field)")
    return data


def _truncate_user_rollups(*, url: str, key: str, user_id: str) -> int:
    """DELETE wearable_daily_metrics rows for the user. Returns rows affected.
    Service_role bypasses RLS. Returns 0 if no rows existed."""
    req = urllib.request.Request(
        f"{url}/rest/v1/wearable_daily_metrics?user_id=eq.{user_id}",
        method="DELETE",
        headers={
            "apikey": key,
            "Authorization": f"Bearer {key}",
            "Prefer": "return=representation",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            body = resp.read().decode("utf-8") or "[]"
            rows = json.loads(body)
            return len(rows) if isinstance(rows, list) else 0
    except urllib.error.HTTPError as e:
        msg = e.read().decode("utf-8", errors="ignore")
        raise SystemExit(f"truncate failed: HTTP {e.code} — {msg[:400]}")


def _upsert_batch(
    *,
    url: str,
    key: str,
    rows: list[dict],
) -> None:
    """Upsert one batch of rollup rows. Conflict key is
    (user_id, source, metric_date) which matches the table's UNIQUE constraint."""
    req = urllib.request.Request(
        f"{url}/rest/v1/wearable_daily_metrics?on_conflict=user_id,source,metric_date",
        data=json.dumps(rows).encode("utf-8"),
        method="POST",
        headers={
            "apikey": key,
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "Prefer": "resolution=merge-duplicates,return=minimal",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            resp.read()
    except urllib.error.HTTPError as e:
        msg = e.read().decode("utf-8", errors="ignore")
        raise SystemExit(f"upsert failed: HTTP {e.code} — {msg[:600]}")


def _to_db_row(rollup: dict, *, user_id: str, source: str) -> dict:
    """Map the export JSON's rollup shape to the wearable_daily_metrics columns.

    The export JSON shape is what `analyze-apple-health-export.py --full`
    emits. Columns that don't exist in the JSON are simply omitted, falling
    back to the DB's defaults (NULL for the biometric numerics, '{}' for
    workouts_summary if missing).
    """
    return {
        "user_id": user_id,
        "source": source,
        "metric_date": rollup["metric_date"],
        "sleep_hours": rollup.get("sleep_hours"),
        "deep_sleep_hours": rollup.get("deep_sleep_hours"),
        "rem_sleep_hours": rollup.get("rem_sleep_hours"),
        "core_sleep_hours": rollup.get("core_sleep_hours"),
        "resting_hr_bpm": rollup.get("resting_hr_bpm"),
        "hr_p10_bpm": rollup.get("hr_p10_bpm"),
        "hr_p50_bpm": rollup.get("hr_p50_bpm"),
        "hr_p90_bpm": rollup.get("hr_p90_bpm"),
        "hrv_sdnn_ms": rollup.get("hrv_sdnn_ms"),
        "respiration_rate": rollup.get("respiration_rate"),
        "workouts_summary": rollup.get(
            "workouts_summary", {"count": 0, "total_minutes": 0, "intensity_proxy": 0}
        ),
        "training_load_7d": rollup.get("training_load_7d"),
    }


def main() -> int:
    ap = argparse.ArgumentParser(
        description="Seed wearable_daily_metrics from an Apple Health export JSON.",
    )
    ap.add_argument("full_json", help="Path to the FULL JSON emitted by analyze-apple-health-export.py --full")
    ap.add_argument("--user-id", required=True, help="UUID of the demo user that will own the rollups.")
    ap.add_argument(
        "--source",
        default="apple_health_export_xml",
        choices=("apple_health", "apple_health_export_xml", "garmin"),
        help="DB source column (must be in the CHECK constraint vocabulary).",
    )
    ap.add_argument("--batch-size", type=int, default=200, help="Rows per HTTP request.")
    ap.add_argument(
        "--truncate-existing",
        action="store_true",
        help="DELETE existing rollups for this user before inserting. Off by default.",
    )
    ap.add_argument(
        "--dry-run",
        action="store_true",
        help="Print what would be sent without making HTTP requests.",
    )
    ap.add_argument(
        "--supabase-url",
        default=os.getenv("SUPABASE_URL"),
        help="Supabase project URL (or env SUPABASE_URL).",
    )
    ap.add_argument(
        "--service-role-key",
        default=os.getenv("SUPABASE_SERVICE_ROLE_KEY"),
        help="Supabase service_role key (or env SUPABASE_SERVICE_ROLE_KEY).",
    )
    args = ap.parse_args()

    if not args.dry_run:
        if not args.supabase_url:
            raise SystemExit("--supabase-url or env SUPABASE_URL required (omit only with --dry-run).")
        if not args.service_role_key:
            raise SystemExit("--service-role-key or env SUPABASE_SERVICE_ROLE_KEY required (omit only with --dry-run).")

    data = _read_full_json(args.full_json)
    rollups: list[dict] = data["rollups"]
    rows = [_to_db_row(r, user_id=args.user_id, source=args.source) for r in rollups]
    n_with_signal = sum(
        1 for r in rows
        if r["sleep_hours"] is not None
        or r["resting_hr_bpm"] is not None
        or r["hrv_sdnn_ms"] is not None
        or (r["workouts_summary"] or {}).get("count", 0) > 0
    )

    print(
        f"loaded {len(rows):,} rollup rows from {args.full_json} "
        f"({n_with_signal:,} with at least one signal), "
        f"source='{args.source}', user_id={args.user_id}",
        file=sys.stderr,
    )

    if args.dry_run:
        print("--dry-run: printing the first row and stopping.", file=sys.stderr)
        print(json.dumps(rows[0], ensure_ascii=False, indent=2))
        return 0

    if args.truncate_existing:
        # Service_role bypasses RLS for this DELETE — intentional dev path.
        n_deleted = _truncate_user_rollups(
            url=args.supabase_url, key=args.service_role_key, user_id=args.user_id
        )
        print(f"truncated: {n_deleted:,} rows removed for user_id={args.user_id}", file=sys.stderr)

    # Batched upsert.
    total = len(rows)
    inserted = 0
    for start in range(0, total, args.batch_size):
        batch = rows[start : start + args.batch_size]
        _upsert_batch(url=args.supabase_url, key=args.service_role_key, rows=batch)
        inserted += len(batch)
        print(f"  upserted {inserted:,} / {total:,}", file=sys.stderr)

    print(f"done. {inserted:,} rows upserted.", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
