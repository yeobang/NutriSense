#!/usr/bin/env python3
"""Streaming inventory + 28-day fixture extractor for Apple Health export.xml.

The export is typically 500 MB - 1 GB. We must NEVER load it into memory or
hand chunks to the language model. Instead, stream with iterparse, clear
elements as we go, and emit a small JSON inventory plus an optional fixture.

Two modes:

  --out PATH                                   inventory only (default)
  --out PATH --fixture PATH --window N         also emit a per-day rollup
                                               fixture for the trailing N days
                                               of HRV/HR/sleep/workout data

Inventory keeps every per-record-type counter, source distribution, date
range, and a recommended 28-day window. Fixture is a list of
WearableDailyRollup-shaped objects (camelCase / ISO date) the TypeScript
provider can read directly.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from xml.etree.ElementTree import iterparse


HRV_TYPE = "HKQuantityTypeIdentifierHeartRateVariabilitySDNN"
HR_TYPE = "HKQuantityTypeIdentifierHeartRate"
RHR_TYPE = "HKQuantityTypeIdentifierRestingHeartRate"
RESP_TYPE = "HKQuantityTypeIdentifierRespiratoryRate"
SLEEP_TYPE = "HKCategoryTypeIdentifierSleepAnalysis"


def _parse_dt(s: str | None) -> datetime | None:
    if not s:
        return None
    # Apple format: "2024-09-01 23:14:33 +0900"
    try:
        return datetime.strptime(s, "%Y-%m-%d %H:%M:%S %z")
    except ValueError:
        return None


def _user_local_date(dt: datetime) -> date:
    # Apple stores tz offset; the user-local day is the one in that tz.
    return dt.date()


def _hours_between(start: datetime, end: datetime) -> float:
    return max(0.0, (end - start).total_seconds() / 3600.0)


def _is_asleep(value: str) -> bool:
    # Both legacy and modern values count as "asleep" if they aren't InBed/Awake.
    return value in {
        "HKCategoryValueSleepAnalysisAsleep",
        "HKCategoryValueSleepAnalysisAsleepCore",
        "HKCategoryValueSleepAnalysisAsleepDeep",
        "HKCategoryValueSleepAnalysisAsleepREM",
        "HKCategoryValueSleepAnalysisAsleepUnspecified",
    }


# Stage buckets — modern Apple Watch records each minute as one of these.
# Legacy "Asleep" / "AsleepUnspecified" (Garmin Connect, older Apple Health) is
# treated as "total only" — we cannot split it into stages.
SLEEP_STAGE_BUCKETS = {
    "HKCategoryValueSleepAnalysisAsleepDeep": "deep",
    "HKCategoryValueSleepAnalysisAsleepREM":  "rem",
    "HKCategoryValueSleepAnalysisAsleepCore": "core",
}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("xml", help="Path to Apple Health export.xml")
    ap.add_argument("--out", required=True, help="Inventory JSON path")
    ap.add_argument("--fixture", help="Optional 28-day fixture JSON path")
    ap.add_argument("--window", type=int, default=28, help="Fixture window in days")
    ap.add_argument(
        "--end",
        help="Last day (YYYY-MM-DD) of fixture window. Defaults to last day with HRV/HR data.",
    )
    ap.add_argument(
        "--full",
        help=(
            "Path for the FULL-export rollup JSON — every day that has any "
            "biometric record gets one rollup row. Use this for seeding a "
            "demo user's wearable_daily_metrics with the entire history "
            "(typically a few-thousand rows / few-hundred KB). The 28-day "
            "fixture (--fixture) still emits separately when both are passed."
        ),
    )
    args = ap.parse_args()

    if not os.path.isfile(args.xml):
        print(f"file not found: {args.xml}", file=sys.stderr)
        return 1

    size_bytes = os.path.getsize(args.xml)
    print(f"streaming {args.xml} ({size_bytes / (1024 * 1024):.1f} MB)", file=sys.stderr)

    # Counters
    record_counts: Counter[str] = Counter()
    sleep_value_counts: Counter[str] = Counter()
    workout_source_counts: Counter[str] = Counter()
    record_source_counts: dict[str, Counter[str]] = defaultdict(Counter)

    overall_min_dt: datetime | None = None
    overall_max_dt: datetime | None = None

    def _merge_intervals_hours(intervals: list[tuple[datetime, datetime]]) -> float:
        """Sum the duration (hours) of the union of overlapping intervals."""
        if not intervals:
            return 0.0
        sorted_iv = sorted(intervals, key=lambda iv: iv[0])
        merged: list[tuple[datetime, datetime]] = [sorted_iv[0]]
        for s, e in sorted_iv[1:]:
            ls, le = merged[-1]
            if s <= le:
                merged[-1] = (ls, max(le, e))
            else:
                merged.append((s, e))
        return sum(_hours_between(s, e) for s, e in merged)

    # Per-day rollup buckets (only the few signals we need for fixture)
    # day -> {hrv: [...], hr: [...], rhr: [...], resp: [...]}
    daily_samples: dict[date, dict[str, list[float]]] = defaultdict(
        lambda: {"hrv": [], "hr": [], "rhr": [], "resp": []}
    )
    # day -> list of (start_dt, end_dt) tuples for asleep intervals.
    # We MERGE overlapping intervals at the end to avoid double-counting when
    # two devices (e.g. Apple Watch + Garmin Connect) both record the same
    # sleep period.
    daily_sleep_intervals: dict[date, list[tuple[datetime, datetime]]] = defaultdict(list)
    # day -> stage_bucket -> list of intervals. Used to split total sleep
    # into deep / rem / core. Legacy "Unspecified" intervals do NOT land here.
    daily_sleep_stage_intervals: dict[date, dict[str, list[tuple[datetime, datetime]]]] = defaultdict(
        lambda: {"deep": [], "rem": [], "core": []}
    )
    daily_workouts: dict[date, list[dict]] = defaultdict(list)

    hrv_days: set[date] = set()
    hr_minute_samples = 0
    n_records = 0
    n_workouts = 0
    n_sleep_records = 0

    # iterparse with element clearing — constant memory.
    context = iterparse(args.xml, events=("end",))
    for _, elem in context:
        tag = elem.tag
        if tag == "Record":
            n_records += 1
            rtype = elem.get("type", "")
            record_counts[rtype] += 1
            src = (elem.get("sourceName") or "").strip()
            record_source_counts[rtype][src] += 1

            start_dt = _parse_dt(elem.get("startDate"))
            end_dt = _parse_dt(elem.get("endDate"))
            value = elem.get("value")

            if start_dt:
                if overall_min_dt is None or start_dt < overall_min_dt:
                    overall_min_dt = start_dt
                if overall_max_dt is None or start_dt > overall_max_dt:
                    overall_max_dt = start_dt

            if rtype == HRV_TYPE and start_dt and value is not None:
                try:
                    daily_samples[_user_local_date(start_dt)]["hrv"].append(float(value))
                    hrv_days.add(_user_local_date(start_dt))
                except ValueError:
                    pass
            elif rtype == HR_TYPE and start_dt and value is not None:
                hr_minute_samples += 1
                try:
                    daily_samples[_user_local_date(start_dt)]["hr"].append(float(value))
                except ValueError:
                    pass
            elif rtype == RHR_TYPE and start_dt and value is not None:
                try:
                    daily_samples[_user_local_date(start_dt)]["rhr"].append(float(value))
                except ValueError:
                    pass
            elif rtype == RESP_TYPE and start_dt and value is not None:
                try:
                    daily_samples[_user_local_date(start_dt)]["resp"].append(float(value))
                except ValueError:
                    pass
            elif rtype == SLEEP_TYPE and start_dt and end_dt and value:
                n_sleep_records += 1
                sleep_value_counts[value] += 1
                if _is_asleep(value):
                    day = _user_local_date(end_dt)
                    iv = (start_dt, end_dt)
                    # Dedupe identical (start, end) pairs across sources.
                    if iv not in daily_sleep_intervals[day]:
                        daily_sleep_intervals[day].append(iv)
                    # Stage-bucket the modern values; legacy Unspecified/Asleep
                    # contribute to total only.
                    bucket = SLEEP_STAGE_BUCKETS.get(value)
                    if bucket is not None:
                        if iv not in daily_sleep_stage_intervals[day][bucket]:
                            daily_sleep_stage_intervals[day][bucket].append(iv)

            elem.clear()
        elif tag == "Workout":
            n_workouts += 1
            src = (elem.get("sourceName") or "").strip()
            workout_source_counts[src] += 1
            wstart = _parse_dt(elem.get("startDate"))
            wend = _parse_dt(elem.get("endDate"))
            try:
                duration_min = float(elem.get("duration") or 0.0)
            except ValueError:
                duration_min = 0.0
            wtype = elem.get("workoutActivityType", "")
            if wstart and wend:
                day = _user_local_date(wstart)
                daily_workouts[day].append(
                    {
                        "type": wtype,
                        "minutes": duration_min if duration_min else _hours_between(wstart, wend) * 60,
                        "source": src,
                    }
                )
                if overall_min_dt is None or wstart < overall_min_dt:
                    overall_min_dt = wstart
                if overall_max_dt is None or wstart > overall_max_dt:
                    overall_max_dt = wstart
            elem.clear()
        elif tag in {"MetadataEntry", "InstantaneousBeatsPerMinute", "WorkoutEvent",
                     "WorkoutRoute", "FileReference", "HeartRateVariabilityMetadataList"}:
            elem.clear()
        # Note: keep top-level HealthData iteration alive — never clear it.

    # ---- Build inventory ----
    def _iso(d: datetime | None) -> str | None:
        if not d:
            return None
        return d.astimezone(timezone.utc).isoformat()

    # Top record types
    top_records = record_counts.most_common(40)

    # Date range of HRV days for window recommendation
    hrv_days_sorted = sorted(hrv_days)
    last_hrv_day = hrv_days_sorted[-1] if hrv_days_sorted else None
    first_hrv_day = hrv_days_sorted[0] if hrv_days_sorted else None

    # Recommend a 28-day window: scan every candidate end-day and pick the one
    # whose 28-day trailing window has the most HRV days, ties broken by sleep
    # coverage. (The user may have used the watch sparsely; the trailing window
    # from the very last HRV day is often near-empty.)
    recommended_window = None
    densest_windows: list[dict] = []
    if hrv_days_sorted:
        # Candidate end-days: every HRV day. For each, count HRV/sleep coverage
        # in the 28-day trailing window.
        candidates = []
        hrv_day_set = set(hrv_days_sorted)
        # Materialize per-day sleep hours via interval merge.
        daily_sleep_hours_map: dict[date, float] = {
            d: _merge_intervals_hours(ivs) for d, ivs in daily_sleep_intervals.items()
        }
        sleep_day_set = {d for d, h in daily_sleep_hours_map.items() if h > 0}
        for end_d in hrv_days_sorted:
            start_d = end_d - timedelta(days=27)
            window_days = [start_d + timedelta(days=i) for i in range(28)]
            n_hrv = sum(1 for d in window_days if d in hrv_day_set)
            n_sleep = sum(1 for d in window_days if d in sleep_day_set)
            candidates.append(
                {
                    "start": start_d.isoformat(),
                    "end": end_d.isoformat(),
                    "days_with_hrv": n_hrv,
                    "days_with_sleep": n_sleep,
                }
            )
        # Balanced score: minimum coverage across both signals + sum (tiebreaker).
        for c in candidates:
            c["balanced_score"] = min(c["days_with_hrv"], c["days_with_sleep"]) * 100 \
                + c["days_with_hrv"] + c["days_with_sleep"]
        candidates.sort(key=lambda c: c["balanced_score"], reverse=True)
        recommended_window = candidates[0]
        densest_windows = candidates[:5]

    inventory = {
        "file": args.xml,
        "size_bytes": size_bytes,
        "earliest_record": _iso(overall_min_dt),
        "latest_record": _iso(overall_max_dt),
        "n_records_total": n_records,
        "n_workouts_total": n_workouts,
        "n_sleep_records_total": n_sleep_records,
        "hr_minute_samples": hr_minute_samples,
        "hrv_present": HRV_TYPE in record_counts,
        "hrv_record_count": record_counts.get(HRV_TYPE, 0),
        "hrv_unique_days": len(hrv_days),
        "hrv_first_day": first_hrv_day.isoformat() if first_hrv_day else None,
        "hrv_last_day": last_hrv_day.isoformat() if last_hrv_day else None,
        "rhr_record_count": record_counts.get(RHR_TYPE, 0),
        "respiratory_record_count": record_counts.get(RESP_TYPE, 0),
        "sleep_value_distribution": dict(sleep_value_counts),
        "sleep_stage_split_present": any(
            v in sleep_value_counts
            for v in (
                "HKCategoryValueSleepAnalysisAsleepCore",
                "HKCategoryValueSleepAnalysisAsleepDeep",
                "HKCategoryValueSleepAnalysisAsleepREM",
            )
        ),
        "workout_source_distribution": dict(workout_source_counts),
        "top_record_types": [
            {"type": t, "count": c, "sources": dict(record_source_counts[t].most_common(8))}
            for t, c in top_records
        ],
        "recommended_28d_window": recommended_window,
        "top_5_densest_28d_windows": densest_windows,
    }

    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(inventory, f, ensure_ascii=False, indent=2)

    # ---- Stdout summary ----
    print(json.dumps({
        "file_size_mb": round(size_bytes / (1024 * 1024), 1),
        "earliest": inventory["earliest_record"],
        "latest": inventory["latest_record"],
        "n_records": n_records,
        "n_workouts": n_workouts,
        "n_sleep_records": n_sleep_records,
        "hrv_present": inventory["hrv_present"],
        "hrv_unique_days": inventory["hrv_unique_days"],
        "hrv_last_day": inventory["hrv_last_day"],
        "rhr_records": inventory["rhr_record_count"],
        "hr_minute_samples": hr_minute_samples,
        "sleep_stage_split": inventory["sleep_stage_split_present"],
        "workout_sources": inventory["workout_source_distribution"],
        "recommended_window": recommended_window,
    }, ensure_ascii=False, indent=2))

    # ---- Shared helpers used by both --fixture and --full ----

    def _median(values: list[float]) -> float | None:
        if not values:
            return None
        s = sorted(values)
        n = len(s)
        mid = n // 2
        if n % 2:
            return s[mid]
        return (s[mid - 1] + s[mid]) / 2

    def _percentile_local(values: list[float], p: float) -> float | None:
        if not values:
            return None
        s = sorted(values)
        if len(s) == 1:
            return s[0]
        k = (len(s) - 1) * (p / 100.0)
        f = int(k)
        c = min(f + 1, len(s) - 1)
        return s[f] + (s[c] - s[f]) * (k - f)

    def _intensity_proxy(workouts: list[dict]) -> float:
        return float(sum(w["minutes"] for w in workouts))

    def _build_one_rollup(d: date) -> dict:
        samples = daily_samples.get(d, {"hrv": [], "hr": [], "rhr": [], "resp": []})
        workouts = daily_workouts.get(d, [])
        sleep_h = _merge_intervals_hours(daily_sleep_intervals.get(d, []))
        stages = daily_sleep_stage_intervals.get(d, {"deep": [], "rem": [], "core": []})
        deep_h = _merge_intervals_hours(stages["deep"])
        rem_h = _merge_intervals_hours(stages["rem"])
        core_h = _merge_intervals_hours(stages["core"])
        rhr = _median(samples["rhr"])
        if rhr is None and samples["hr"]:
            hrs = sorted(samples["hr"])
            low = hrs[: max(1, len(hrs) // 10)]
            rhr = sum(low) / len(low) if low else None
        hr_p10 = _percentile_local(samples["hr"], 10) if samples["hr"] else None
        hr_p50 = _percentile_local(samples["hr"], 50) if samples["hr"] else None
        hr_p90 = _percentile_local(samples["hr"], 90) if samples["hr"] else None
        return {
            "metric_date": d.isoformat(),
            "sleep_hours": round(sleep_h, 2) if sleep_h > 0 else None,
            "deep_sleep_hours": round(deep_h, 2) if deep_h > 0 else None,
            "rem_sleep_hours": round(rem_h, 2) if rem_h > 0 else None,
            "core_sleep_hours": round(core_h, 2) if core_h > 0 else None,
            "resting_hr_bpm": round(rhr, 1) if rhr is not None else None,
            "hr_p10_bpm": round(hr_p10, 1) if hr_p10 is not None else None,
            "hr_p50_bpm": round(hr_p50, 1) if hr_p50 is not None else None,
            "hr_p90_bpm": round(hr_p90, 1) if hr_p90 is not None else None,
            "hrv_sdnn_ms": round(_median(samples["hrv"]), 1) if samples["hrv"] else None,
            "respiration_rate": round(_median(samples["resp"]), 2) if samples["resp"] else None,
            "workouts_summary": {
                "count": len(workouts),
                "total_minutes": round(sum(w["minutes"] for w in workouts), 1),
                "intensity_proxy": round(_intensity_proxy(workouts), 1),
            },
            "training_load_7d": None,  # filled by the caller
        }

    def _fill_training_load(rollups: list[dict]) -> None:
        # Rolling 7-day sum of intensity_proxy, only when ≥ 4 of those 7
        # days had a workout — same conservative guard the recovery spec uses.
        for i, r in enumerate(rollups):
            window = rollups[max(0, i - 6) : i + 1]
            non_zero_days = sum(1 for w in window if w["workouts_summary"]["count"] > 0)
            if non_zero_days >= 4:
                r["training_load_7d"] = round(
                    sum(w["workouts_summary"]["intensity_proxy"] for w in window), 1
                )

    # ---- Optional fixture ----
    if args.fixture:
        if args.end:
            try:
                end_d = date.fromisoformat(args.end)
            except ValueError:
                print(f"bad --end {args.end}", file=sys.stderr)
                return 2
        elif last_hrv_day:
            end_d = last_hrv_day
        else:
            print("no HRV days — cannot build fixture", file=sys.stderr)
            return 2
        start_d = end_d - timedelta(days=args.window - 1)

        rollups: list[dict] = []
        cur = start_d
        while cur <= end_d:
            rollups.append(_build_one_rollup(cur))
            cur += timedelta(days=1)
        _fill_training_load(rollups)

        with open(args.fixture, "w", encoding="utf-8") as f:
            json.dump(
                {
                    "source": "apple_health_export_xml",
                    "window_start": start_d.isoformat(),
                    "window_end": end_d.isoformat(),
                    "rollups": rollups,
                },
                f,
                ensure_ascii=False,
                indent=2,
            )
        print(f"fixture written: {args.fixture} ({len(rollups)} days)", file=sys.stderr)

    # ---- Optional full-export rollup dump ----
    if args.full:
        # Union of every day where ANY biometric record landed. Days with
        # zero signal are skipped so the dump stays compact (rolling-load
        # backfill happens AFTER the iteration so adjacent gaps are fine).
        day_set: set[date] = set()
        day_set.update(daily_samples.keys())
        day_set.update(daily_sleep_intervals.keys())
        day_set.update(daily_sleep_stage_intervals.keys())
        day_set.update(daily_workouts.keys())
        if not day_set:
            print("no data days — cannot build full dump", file=sys.stderr)
            return 2

        first_day = min(day_set)
        last_day = max(day_set)
        # Emit a row per day in [first_day, last_day] — including empty days —
        # so the recovery analyzer's rolling-window math sees gaps as gaps,
        # not as missing rows. The empty days have all-null fields and zero
        # workouts; they're cheap (~70 bytes each).
        full_rollups: list[dict] = []
        cur = first_day
        while cur <= last_day:
            full_rollups.append(_build_one_rollup(cur))
            cur += timedelta(days=1)
        _fill_training_load(full_rollups)

        with open(args.full, "w", encoding="utf-8") as f:
            json.dump(
                {
                    "source": "apple_health_export_xml",
                    "window_start": first_day.isoformat(),
                    "window_end": last_day.isoformat(),
                    "rollups": full_rollups,
                },
                f,
                ensure_ascii=False,
                indent=2,
            )
        n_with_signal = sum(
            1 for r in full_rollups
            if r["sleep_hours"] is not None
            or r["resting_hr_bpm"] is not None
            or r["hrv_sdnn_ms"] is not None
            or r["workouts_summary"]["count"] > 0
        )
        print(
            f"full dump written: {args.full} "
            f"({len(full_rollups)} days, {n_with_signal} with at least one signal, "
            f"{first_day} ~ {last_day})",
            file=sys.stderr,
        )

    return 0


if __name__ == "__main__":
    sys.exit(main())
