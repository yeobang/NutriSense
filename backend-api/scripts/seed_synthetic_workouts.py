"""Seed synthetic workout sessions into a running local backend API.

Reads the JSON produced by generate_synthetic_workouts.py and POSTs it to
the local backend. Useful for manual testing of the cardio efficiency engine
end-to-end without a real device.

Usage:
    python scripts/seed_synthetic_workouts.py --url http://localhost:8000 --token <jwt>
    python scripts/seed_synthetic_workouts.py --url http://localhost:8000 --token <jwt> \\
        --input workouts.json

If --input is omitted, generates data on-the-fly using the default parameters.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from datetime import date
from typing import Any

try:
    import httpx
except ImportError:
    print("httpx is required: pip install httpx", file=sys.stderr)
    sys.exit(1)


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------


def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Seed synthetic workout sessions into the NutriSense backend.",
    )
    parser.add_argument(
        "--url",
        default="http://localhost:8000",
        help="Base URL of the backend API (default: http://localhost:8000).",
    )
    parser.add_argument(
        "--token",
        required=True,
        help="Supabase JWT for the test user.",
    )
    parser.add_argument(
        "--input",
        default=None,
        help="Path to JSON file from generate_synthetic_workouts.py. Generates on-the-fly if omitted.",
    )
    parser.add_argument(
        "--weeks",
        type=int,
        default=16,
        help="Number of weeks to generate when --input is omitted (default: 16).",
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=42,
        help="Random seed for generation when --input is omitted (default: 42).",
    )
    parser.add_argument(
        "--batch-size",
        type=int,
        default=10,
        help="Number of sessions per POST request (default: 10).",
    )
    parser.add_argument(
        "--compute-snapshots",
        action="store_true",
        default=False,
        help="Trigger weekly efficiency snapshot computation after seeding.",
    )
    return parser.parse_args()


# ---------------------------------------------------------------------------
# Seeding helpers
# ---------------------------------------------------------------------------


def _load_sessions(args: argparse.Namespace) -> list[dict[str, Any]]:
    """Load or generate sessions."""
    if args.input:
        with open(args.input, encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, list):
            return data
        if isinstance(data, dict) and "workout_sessions" in data:
            return data["workout_sessions"]
        print(f"Unexpected input format in {args.input}", file=sys.stderr)
        sys.exit(1)
    else:
        # Import the generator module from the same scripts directory.
        import os
        scripts_dir = os.path.dirname(os.path.abspath(__file__))
        sys.path.insert(0, scripts_dir)
        from generate_synthetic_workouts import generate_workouts  # type: ignore
        sessions, _ = generate_workouts(weeks=args.weeks, seed=args.seed)
        return sessions


def _post_batch(
    *,
    client: httpx.Client,
    base_url: str,
    sessions: list[dict],
    token: str,
    batch_idx: int,
) -> dict:
    """POST a single batch to POST /v1/workouts/sessions."""
    payload = {
        "sessions": sessions,
        "source": "manual",
    }
    resp = client.post(
        f"{base_url.rstrip('/')}/v1/workouts/sessions",
        json=payload,
        headers={"Authorization": f"Bearer {token}"},
        timeout=30.0,
    )
    if resp.status_code not in (200, 202):
        print(
            f"  [batch {batch_idx}] ERROR {resp.status_code}: {resp.text[:200]}",
            file=sys.stderr,
        )
        return {"accepted": 0, "skipped": len(sessions), "errors": [str(resp.status_code)]}

    return resp.json()


def _trigger_compute(
    *,
    client: httpx.Client,
    base_url: str,
    token: str,
    week_start: str,
) -> None:
    """POST /v1/workouts/efficiency/compute for a given week."""
    resp = client.post(
        f"{base_url.rstrip('/')}/v1/workouts/efficiency/compute",
        json={"week_start_date": week_start},
        headers={"Authorization": f"Bearer {token}"},
        timeout=60.0,
    )
    if resp.status_code == 200:
        data = resp.json()
        print(
            f"  Computed week {week_start}: phase={data.get('adaptation_phase')} "
            f"confidence={data.get('confidence')} "
            f"signals={data.get('active_signal_codes')}",
        )
    else:
        print(f"  Compute {week_start} FAILED {resp.status_code}: {resp.text[:100]}", file=sys.stderr)


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------


def main() -> None:
    args = _parse_args()

    print(f"Loading sessions...", file=sys.stderr)
    sessions = _load_sessions(args)
    print(f"Loaded {len(sessions)} sessions.", file=sys.stderr)

    total_accepted = 0
    total_skipped = 0
    total_errors: list[str] = []

    with httpx.Client() as client:
        # Batch the sessions.
        for i in range(0, len(sessions), args.batch_size):
            batch = sessions[i : i + args.batch_size]
            result = _post_batch(
                client=client,
                base_url=args.url,
                sessions=batch,
                token=args.token,
                batch_idx=i // args.batch_size + 1,
            )
            total_accepted += result.get("accepted", 0)
            total_skipped += result.get("skipped", 0)
            total_errors.extend(result.get("errors", []))
            print(
                f"  Batch {i // args.batch_size + 1}: "
                f"+{result.get('accepted', 0)} accepted, "
                f"{result.get('skipped', 0)} skipped",
            )
            time.sleep(0.1)  # gentle rate limiting

        print(
            f"\nIngestion complete: {total_accepted} accepted, "
            f"{total_skipped} skipped, {len(total_errors)} errors."
        )

        if total_errors:
            print("Errors:", file=sys.stderr)
            for e in total_errors[:10]:
                print(f"  {e}", file=sys.stderr)

        if args.compute_snapshots:
            # Collect unique weeks from the seeded sessions.
            weeks_seen: set[str] = set()
            for s in sessions:
                d_str = s.get("workout_date", "")
                if d_str:
                    try:
                        d = date.fromisoformat(str(d_str))
                        monday = d - timedelta(days=d.weekday())
                        weeks_seen.add(monday.isoformat())
                    except ValueError:
                        pass
            from datetime import timedelta

            print(f"\nTriggering efficiency snapshot compute for {len(weeks_seen)} weeks...")
            for week_start in sorted(weeks_seen):
                _trigger_compute(
                    client=client,
                    base_url=args.url,
                    token=args.token,
                    week_start=week_start,
                )
                time.sleep(0.2)


if __name__ == "__main__":
    from datetime import timedelta
    main()
