"""
CLI entry point for the push notification scheduler.

Invoked by cron (Fly machines, GH Actions, or any external worker that
can run `python scripts/run_notification_scheduler.py`). Reads Supabase
credentials from the same `.env` the FastAPI process uses.

Usage:
    python scripts/run_notification_scheduler.py
    python scripts/run_notification_scheduler.py --topics daily_intake_reminder,sync_status
    python scripts/run_notification_scheduler.py --dry-run

Output: pretty-printed JSON summary on stdout. Exit code 0 even on per-user
send failures — those are aggregated into the JSON, not raised. Exit code
non-zero only on hard config errors (missing Supabase env, unknown topic).

Cron pattern recommendation: run once at 08:00 Asia/Seoul daily for the
'daily_intake_reminder' + 'sync_status' topics; 'caution_alert' can run
on the same schedule since the streak rule self-throttles to qualifying
users.
"""

from __future__ import annotations

import argparse
import json
import logging
import sys
from datetime import datetime, timezone
from pathlib import Path

# Make `app.*` importable when run from anywhere.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.core.supabase import get_supabase  # noqa: E402
from app.services.notification_scheduler import (  # noqa: E402
    TRIGGERS,
    run_scheduler,
)


def _parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Run the push notification scheduler once."
    )
    parser.add_argument(
        "--topics",
        type=str,
        default="",
        help=(
            "Comma-separated topic list to run. Default: all known topics "
            f"({','.join(sorted(TRIGGERS.keys()))})."
        ),
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help=(
            "Scan triggers and print candidate counts, but DO NOT call Expo. "
            "Useful for smoke-testing a cron config before going live."
        ),
    )
    parser.add_argument(
        "--as-of",
        type=str,
        default="",
        help=(
            "ISO timestamp to treat as 'now' (UTC). Useful for replay/backfill. "
            "Default: actual UTC now."
        ),
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    args = _parse_args(argv or sys.argv[1:])

    topics = [t.strip() for t in args.topics.split(",") if t.strip()] or None
    if topics:
        unknown = [t for t in topics if t not in TRIGGERS]
        if unknown:
            print(
                f"error: unknown topic(s): {unknown}. "
                f"Known: {sorted(TRIGGERS.keys())}",
                file=sys.stderr,
            )
            return 2

    if args.as_of:
        try:
            as_of_utc = datetime.fromisoformat(args.as_of)
        except ValueError as exc:
            print(f"error: bad --as-of: {exc}", file=sys.stderr)
            return 2
        if as_of_utc.tzinfo is None:
            as_of_utc = as_of_utc.replace(tzinfo=timezone.utc)
    else:
        as_of_utc = datetime.now(tz=timezone.utc)

    supabase = get_supabase()

    if args.dry_run:
        # Scan-only path: call each trigger directly, count candidates, do
        # NOT call send_to_user. The scheduler module's pipeline is still
        # the right shape for prod; this branch sidesteps it on purpose.
        from app.services.notification_scheduler import TRIGGERS as _TRIGGERS

        out: dict[str, object] = {"dry_run": True, "as_of_utc": as_of_utc.isoformat()}
        for topic in (topics or list(_TRIGGERS.keys())):
            cands = _TRIGGERS[topic](supabase, as_of_utc)
            out[topic] = {"scanned": len(cands)}
        print(json.dumps(out, indent=2, ensure_ascii=False))
        return 0

    result = run_scheduler(supabase=supabase, as_of_utc=as_of_utc, topics=topics)
    print(json.dumps(result, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
