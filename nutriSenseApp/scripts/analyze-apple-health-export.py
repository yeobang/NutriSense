#!/usr/bin/env python3
"""Streaming inventory of an Apple Health export.

Reads a (possibly gzipped or zipped) Apple Health `export.xml` and emits a
compact JSON summary: record counts by type, source distribution, date
range, sample records for each interesting type, and sleep value
distribution. Output is small (<200KB) so it can be handed to an LLM
without burning context on raw samples.

Why streaming: the XML can be 100MB-1GB+. We use `iterparse` with
`elem.clear()` so memory stays under ~500MB even for the largest exports.

Why this script exists separately: it must run BEFORE we look at the file,
so the LLM never reads the raw XML directly. Run it once locally, hand the
JSON to the next prompt, then continue.

Usage
-----
    python analyze-apple-health-export.py <path/to/export.xml>
    python analyze-apple-health-export.py <path/to/export.xml.gz>
    python analyze-apple-health-export.py <path/to/export.zip>
    python analyze-apple-health-export.py <path> --out inventory.json
    python analyze-apple-health-export.py <path> --limit 50000  # debug

Output written to: ./health-export-inventory.json by default.

NEVER commit the JSON output if it's from a real user — it includes
sample records that may contain timestamps or device names. The inventory
file is for development analysis, not the repo.
"""
from __future__ import annotations

import argparse
import gzip
import json
import os
import sys
import zipfile
from collections import Counter, defaultdict
from xml.etree.ElementTree import iterparse

# HealthKit type identifiers we track in detail. Everything else is still
# counted, but only these get sample records + per-source breakdowns.
INTERESTING_TYPES = frozenset(
    {
        # Recovery primary
        "HKQuantityTypeIdentifierHeartRate",
        "HKQuantityTypeIdentifierRestingHeartRate",
        "HKQuantityTypeIdentifierHeartRateVariabilitySDNN",
        "HKCategoryTypeIdentifierSleepAnalysis",
        "HKQuantityTypeIdentifierRespiratoryRate",
        # Activity
        "HKQuantityTypeIdentifierStepCount",
        "HKQuantityTypeIdentifierActiveEnergyBurned",
        "HKQuantityTypeIdentifierBasalEnergyBurned",
        "HKQuantityTypeIdentifierDistanceWalkingRunning",
        "HKQuantityTypeIdentifierDistanceCycling",
        "HKQuantityTypeIdentifierFlightsClimbed",
        "HKQuantityTypeIdentifierAppleExerciseTime",
        "HKQuantityTypeIdentifierAppleStandTime",
        "HKQuantityTypeIdentifierVO2Max",
        # Body composition
        "HKQuantityTypeIdentifierBodyMass",
        "HKQuantityTypeIdentifierBodyMassIndex",
        "HKQuantityTypeIdentifierBodyFatPercentage",
        # Gait / over-training proxy
        "HKQuantityTypeIdentifierWalkingSpeed",
        "HKQuantityTypeIdentifierWalkingStepLength",
        "HKQuantityTypeIdentifierWalkingAsymmetryPercentage",
        # Optional (Apple Watch only)
        "HKQuantityTypeIdentifierOxygenSaturation",
        "HKQuantityTypeIdentifierAppleSleepingWristTemperature",
    }
)

SAMPLES_PER_TYPE = 3


def open_stream(path: str):
    """Return a binary stream from .xml, .xml.gz, or .zip (export.xml inside)."""
    lower = path.lower()
    if lower.endswith(".gz"):
        return gzip.open(path, "rb")
    if lower.endswith(".zip"):
        zf = zipfile.ZipFile(path)
        names = [n for n in zf.namelist() if n.endswith("export.xml")]
        if not names:
            raise SystemExit(f"export.xml not found inside {path}")
        return zf.open(names[0])
    return open(path, "rb")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("path", help="Path to export.xml / .xml.gz / export.zip")
    ap.add_argument(
        "--out",
        default="health-export-inventory.json",
        help="Output JSON path (default: ./health-export-inventory.json)",
    )
    ap.add_argument(
        "--limit",
        type=int,
        default=None,
        help="Stop after N records (debug aid for big files).",
    )
    args = ap.parse_args()

    if not os.path.exists(args.path):
        print(f"Not found: {args.path}", file=sys.stderr)
        return 1

    counts: Counter[str] = Counter()
    src_per_type: dict[str, Counter[str]] = defaultdict(Counter)
    samples_per_type: dict[str, list[dict]] = defaultdict(list)
    days_with_data: dict[str, set[str]] = defaultdict(set)
    type_first: dict[str, str] = {}
    type_last: dict[str, str] = {}
    workouts_count: Counter[str] = Counter()
    workouts_source: Counter[str] = Counter()
    workout_first = ""
    workout_last = ""
    sleep_value_dist: Counter[str] = Counter()
    sleep_source_dist: Counter[str] = Counter()

    record_seen = 0
    stream = open_stream(args.path)
    try:
        for event, elem in iterparse(stream, events=("end",)):
            tag = elem.tag
            if tag == "Record":
                record_seen += 1
                rtype = elem.get("type", "")
                source = elem.get("sourceName", "")
                start = elem.get("startDate", "")
                counts[rtype] += 1
                src_per_type[rtype][source] += 1
                day = start[:10]
                if day:
                    days_with_data[rtype].add(day)
                if rtype:
                    if rtype not in type_first or start < type_first[rtype]:
                        type_first[rtype] = start
                    if rtype not in type_last or start > type_last[rtype]:
                        type_last[rtype] = start
                if rtype == "HKCategoryTypeIdentifierSleepAnalysis":
                    sleep_value_dist[elem.get("value", "")] += 1
                    sleep_source_dist[source] += 1
                if (
                    rtype in INTERESTING_TYPES
                    and len(samples_per_type[rtype]) < SAMPLES_PER_TYPE
                ):
                    samples_per_type[rtype].append(
                        {
                            "startDate": start,
                            "endDate": elem.get("endDate", ""),
                            "value": elem.get("value", ""),
                            "unit": elem.get("unit", ""),
                            "sourceName": source,
                        }
                    )
                elem.clear()
                if args.limit and record_seen >= args.limit:
                    break
            elif tag == "Workout":
                wtype = elem.get("workoutActivityType", "")
                wstart = elem.get("startDate", "")
                workouts_count[wtype] += 1
                workouts_source[elem.get("sourceName", "")] += 1
                if wstart:
                    if not workout_first or wstart < workout_first:
                        workout_first = wstart
                    if not workout_last or wstart > workout_last:
                        workout_last = wstart
                elem.clear()
            elif tag in ("Me", "MetadataEntry", "WorkoutEvent", "WorkoutRoute"):
                # Skip PII / route data — we never need them.
                elem.clear()
    finally:
        stream.close()

    interesting_detail = {}
    for t in sorted(INTERESTING_TYPES):
        if counts[t] == 0:
            continue
        interesting_detail[t] = {
            "count": counts[t],
            "first": type_first.get(t),
            "last": type_last.get(t),
            "days_covered": len(days_with_data[t]),
            "sources": dict(src_per_type[t].most_common()),
            "samples": samples_per_type[t],
        }

    out = {
        "input_path": os.path.abspath(args.path),
        "scanned_records": record_seen,
        "scan_truncated": bool(args.limit and record_seen >= args.limit),
        "all_record_counts": dict(counts.most_common()),
        "interesting_types_detail": interesting_detail,
        "missing_interesting_types": sorted(
            t for t in INTERESTING_TYPES if counts[t] == 0
        ),
        "workouts": {
            "total": sum(workouts_count.values()),
            "by_type": dict(workouts_count.most_common()),
            "by_source": dict(workouts_source.most_common()),
            "first": workout_first,
            "last": workout_last,
        },
        "sleep_value_distribution": dict(sleep_value_dist.most_common()),
        "sleep_source_distribution": dict(sleep_source_dist.most_common()),
    }

    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(out, f, indent=2, ensure_ascii=False)

    # Stdout summary — keep tight; this is the line the LLM reads.
    print(f"Wrote {args.out}")
    print(f"Records scanned: {record_seen:,}")
    print(f"Distinct types: {len(counts):,}")
    if interesting_detail:
        print("Interesting types present:")
        for t, info in interesting_detail.items():
            short = t.replace("HKQuantityTypeIdentifier", "").replace(
                "HKCategoryTypeIdentifier", "[cat]"
            )
            print(f"  {short}: {info['count']:,} rows, {info['days_covered']} days")
    missing = sorted(t for t in INTERESTING_TYPES if counts[t] == 0)
    if missing:
        print("Interesting types MISSING:")
        for t in missing:
            short = t.replace("HKQuantityTypeIdentifier", "").replace(
                "HKCategoryTypeIdentifier", "[cat]"
            )
            print(f"  {short}")
    if out["workouts"]["total"]:
        print(f"Workouts: {out['workouts']['total']} ({len(out['workouts']['by_type'])} types)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
