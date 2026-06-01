"""Synthetic workout session generator for cardio efficiency engine testing.

Generates N weeks of realistic running sessions for a single runner persona,
simulating the base → build → plateau → intervention → peak training arc.

Usage:
    python scripts/generate_synthetic_workouts.py
    python scripts/generate_synthetic_workouts.py --weeks 16 --seed 42
    python scripts/generate_synthetic_workouts.py --output workouts.json
"""

from __future__ import annotations

import argparse
import json
import math
import random
import sys
from datetime import date, timedelta
from typing import Any

# ---------------------------------------------------------------------------
# Runner persona defaults
# ---------------------------------------------------------------------------

_BASE_HR = 148.0           # avg HR in week 1
_BASE_PACE = 360.0         # sec/km in week 1 (~6:00/km)
_BASE_AEROBIC_DECOUPLING = 6.0
_BASE_HRR_60S = 18.0

_WEEKS_BASE = (1, 6)
_WEEKS_BUILD = (7, 10)
_WEEKS_PLATEAU = (11, 12)
_WEEKS_INTERVENTION = (13, 14)  # magnesium_start event
_WEEKS_PEAK = (15, 16)

_TARGET_PACE = 330.0   # sec/km at week 16 (~5:30/km)
_TARGET_HR = 138.0     # lower HR as efficiency improves
_TARGET_AEROBIC_DECOUPLING = 3.0
_TARGET_HRR_60S = 26.0

# Weekly HEI improvement rates by phase.
_HEI_RATES = {
    "base":         0.006,    # +0.6%/week
    "build":        0.002,    # +0.2%/week
    "plateau":      0.000,    # flat
    "intervention": 0.004,    # +0.4%/week after magnesium_start
    "peak":         0.002,    # taper
}

# Noise standard deviations.
_NOISE_HR = 3.0
_NOISE_PACE = 8.0
_NOISE_DECOUPLING = 1.2
_NOISE_HRR = 2.0
_NOISE_TEMP = 2.0

_USER_ID = "00000000-0000-0000-0000-000000000001"


# ---------------------------------------------------------------------------
# Phase helpers
# ---------------------------------------------------------------------------


def _get_phase(week: int) -> str:
    """Return phase name for a given week (1-indexed)."""
    if _WEEKS_BASE[0] <= week <= _WEEKS_BASE[1]:
        return "base"
    if _WEEKS_BUILD[0] <= week <= _WEEKS_BUILD[1]:
        return "build"
    if _WEEKS_PLATEAU[0] <= week <= _WEEKS_PLATEAU[1]:
        return "plateau"
    if _WEEKS_INTERVENTION[0] <= week <= _WEEKS_INTERVENTION[1]:
        return "intervention"
    return "peak"


def _cumulative_improvement(week: int) -> float:
    """Total fractional HEI improvement accumulated up to (but not including) `week`."""
    total = 0.0
    for w in range(1, week):
        phase = _get_phase(w)
        total += _HEI_RATES[phase]
    return total


def _lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def _target_avg_hr(week: int, total_weeks: int) -> float:
    t = min(1.0, (week - 1) / max(total_weeks - 1, 1))
    improvement = _cumulative_improvement(week)
    raw = _BASE_HR - (_BASE_HR - _TARGET_HR) * improvement * 3.0
    return max(_TARGET_HR, raw)


def _target_pace(week: int, total_weeks: int) -> float:
    t = min(1.0, (week - 1) / max(total_weeks - 1, 1))
    improvement = _cumulative_improvement(week)
    raw = _BASE_PACE - (_BASE_PACE - _TARGET_PACE) * improvement * 2.5
    return max(_TARGET_PACE, raw)


def _target_decoupling(week: int) -> float:
    improvement = _cumulative_improvement(week)
    raw = _BASE_AEROBIC_DECOUPLING - (_BASE_AEROBIC_DECOUPLING - _TARGET_AEROBIC_DECOUPLING) * improvement * 3.0
    return max(_TARGET_AEROBIC_DECOUPLING, raw)


def _target_hrr(week: int) -> float:
    improvement = _cumulative_improvement(week)
    raw = _BASE_HRR_60S + (_TARGET_HRR_60S - _BASE_HRR_60S) * improvement * 3.0
    return min(_TARGET_HRR_60S, raw)


# ---------------------------------------------------------------------------
# Zone distribution generator
# ---------------------------------------------------------------------------


def _zone_distribution(avg_hr: float, phase: str, rng: random.Random) -> dict[str, float]:
    """Return a realistic zone distribution based on HR and training phase."""
    # Base distribution: mostly zone 2 for easy runs.
    if phase in ("base", "recovery"):
        z1 = rng.uniform(10.0, 20.0)
        z2 = rng.uniform(50.0, 65.0)
        z3 = rng.uniform(10.0, 20.0)
        z4 = rng.uniform(5.0, 12.0)
        z5 = rng.uniform(1.0, 5.0)
    elif phase == "build":
        z1 = rng.uniform(5.0, 15.0)
        z2 = rng.uniform(40.0, 55.0)
        z3 = rng.uniform(15.0, 25.0)
        z4 = rng.uniform(10.0, 20.0)
        z5 = rng.uniform(2.0, 8.0)
    elif phase in ("plateau", "intervention"):
        z1 = rng.uniform(5.0, 15.0)
        z2 = rng.uniform(40.0, 55.0)
        z3 = rng.uniform(15.0, 22.0)
        z4 = rng.uniform(12.0, 20.0)
        z5 = rng.uniform(2.0, 8.0)
    else:  # peak / taper
        z1 = rng.uniform(10.0, 20.0)
        z2 = rng.uniform(45.0, 60.0)
        z3 = rng.uniform(10.0, 18.0)
        z4 = rng.uniform(8.0, 15.0)
        z5 = rng.uniform(2.0, 5.0)

    total = z1 + z2 + z3 + z4 + z5
    return {
        "zone_1_pct": round(z1 / total * 100, 1),
        "zone_2_pct": round(z2 / total * 100, 1),
        "zone_3_pct": round(z3 / total * 100, 1),
        "zone_4_pct": round(z4 / total * 100, 1),
        "zone_5_pct": round(z5 / total * 100, 1),
    }


# ---------------------------------------------------------------------------
# Single session generator
# ---------------------------------------------------------------------------


def _generate_session(
    week: int,
    session_in_week: int,
    week_start: date,
    total_weeks: int,
    rng: random.Random,
) -> dict[str, Any]:
    """Generate one synthetic running session for the given week."""
    phase = _get_phase(week)

    session_day = week_start + timedelta(days=session_in_week * 2)  # Mon/Wed/Fri spacing

    # Vary distance: short/medium/long across the 3 sessions.
    if session_in_week == 0:
        distance_m = rng.uniform(5000, 8000)    # easy short
    elif session_in_week == 1:
        distance_m = rng.uniform(8000, 14000)   # medium
    else:
        distance_m = rng.uniform(10000, 18000)  # long run

    distance_m = round(distance_m, 0)

    avg_hr = _target_avg_hr(week, total_weeks) + rng.gauss(0, _NOISE_HR)
    avg_hr = max(110.0, min(180.0, avg_hr))

    avg_pace = _target_pace(week, total_weeks) + rng.gauss(0, _NOISE_PACE)
    avg_pace = max(280.0, min(450.0, avg_pace))

    duration_seconds = int(distance_m / 1000.0 * avg_pace)

    # HR halves: small drift upward in first/second half.
    decoupling = _target_decoupling(week) + rng.gauss(0, _NOISE_DECOUPLING)
    decoupling = max(0.5, decoupling)
    hr_drift_pct = decoupling  # use as proxy

    hr_first = avg_hr / (1.0 + hr_drift_pct / 200.0)
    hr_second = hr_first * (1.0 + hr_drift_pct / 100.0)

    hrr_60s = _target_hrr(week) + rng.gauss(0, _NOISE_HRR)
    hrr_60s = max(8.0, min(40.0, hrr_60s))

    temperature_c = rng.uniform(15.0, 22.0) + rng.gauss(0, _NOISE_TEMP)
    temperature_c = round(max(5.0, min(35.0, temperature_c)), 1)

    elevation_gain_m = round(rng.uniform(10.0, 80.0), 1)

    zones = _zone_distribution(avg_hr, phase, rng)

    # Overreaching plateau: inflate drift in weeks 11-12.
    if _WEEKS_PLATEAU[0] <= week <= _WEEKS_PLATEAU[1]:
        decoupling = decoupling + rng.uniform(2.0, 4.0)
        hr_drift_pct = decoupling

    training_phase_map = {
        "base": "base",
        "build": "build",
        "plateau": "build",
        "intervention": "build",
        "peak": "peak",
    }

    return {
        "user_id": _USER_ID,
        "source": "manual",
        "source_workout_id": f"synthetic_w{week:02d}_s{session_in_week}_d{session_day.isoformat()}",
        "workout_date": session_day.isoformat(),
        "workout_type": "running",
        "duration_seconds": duration_seconds,
        "distance_m": distance_m,
        "elevation_gain_m": elevation_gain_m,
        "avg_pace_sec_per_km": round(avg_pace, 1),
        "avg_hr_bpm": round(avg_hr, 1),
        "max_hr_bpm": round(avg_hr + rng.uniform(10.0, 25.0), 1),
        "hr_first_half_avg": round(hr_first, 1),
        "hr_second_half_avg": round(hr_second, 1),
        "hr_drift_pct": round(hr_drift_pct, 2),
        "hrr_60s_bpm": round(hrr_60s, 1),
        "hrr_120s_bpm": round(hrr_60s + rng.uniform(5.0, 12.0), 1),
        "zone_1_pct": zones["zone_1_pct"],
        "zone_2_pct": zones["zone_2_pct"],
        "zone_3_pct": zones["zone_3_pct"],
        "zone_4_pct": zones["zone_4_pct"],
        "zone_5_pct": zones["zone_5_pct"],
        "temperature_c": temperature_c,
        "aerobic_decoupling_pct": round(decoupling, 2),
        "training_phase": training_phase_map.get(phase, "base"),
        "is_maf_test": False,
    }


# ---------------------------------------------------------------------------
# Lifestyle events
# ---------------------------------------------------------------------------


def _generate_lifestyle_events(weeks: int, week_zero: date) -> list[dict[str, Any]]:
    """Generate the magnesium_start event at week 13."""
    events: list[dict[str, Any]] = []
    if weeks >= 13:
        event_date = week_zero + timedelta(weeks=12)  # start of week 13
        events.append({
            "user_id": _USER_ID,
            "event_date": event_date.isoformat(),
            "event_type": "supplement_start",
            "event_label": "magnesium_start",
            "event_details": {"supplement": "magnesium_glycinate", "dose_mg": 300},
            "auto_detected": False,
            "is_experiment_anchor": True,
        })
    return events


# ---------------------------------------------------------------------------
# Main generator
# ---------------------------------------------------------------------------


def generate_workouts(
    weeks: int = 16,
    seed: int = 42,
    start_date: date | None = None,
) -> tuple[list[dict], list[dict]]:
    """Generate synthetic workout sessions and lifestyle events.

    Args:
        weeks: Number of weeks to simulate.
        seed: Random seed for reproducibility.
        start_date: Monday of week 1. Defaults to 16 weeks before today.

    Returns:
        (sessions, lifestyle_events) — lists of dicts matching DB schemas.
    """
    rng = random.Random(seed)

    if start_date is None:
        today = date.today()
        week_zero = today - timedelta(weeks=weeks)
        # Align to Monday.
        week_zero = week_zero - timedelta(days=week_zero.weekday())
    else:
        week_zero = start_date

    sessions: list[dict] = []
    for week in range(1, weeks + 1):
        week_start = week_zero + timedelta(weeks=week - 1)
        for session_in_week in range(3):  # 3 sessions per week
            session = _generate_session(
                week=week,
                session_in_week=session_in_week,
                week_start=week_start,
                total_weeks=weeks,
                rng=rng,
            )
            sessions.append(session)

    lifestyle_events = _generate_lifestyle_events(weeks, week_zero)

    return sessions, lifestyle_events


# ---------------------------------------------------------------------------
# CLI entry point
# ---------------------------------------------------------------------------


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Generate synthetic running sessions for cardio efficiency engine testing.",
    )
    parser.add_argument(
        "--weeks",
        type=int,
        default=16,
        help="Number of training weeks to simulate (default: 16).",
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=42,
        help="Random seed for reproducibility (default: 42).",
    )
    parser.add_argument(
        "--output",
        type=str,
        default=None,
        help="Output JSON file path. Defaults to stdout.",
    )
    parser.add_argument(
        "--include-events",
        action="store_true",
        default=False,
        help="Include lifestyle_events in the output JSON.",
    )
    args = parser.parse_args()

    sessions, lifestyle_events = generate_workouts(weeks=args.weeks, seed=args.seed)

    if args.include_events:
        output = {
            "workout_sessions": sessions,
            "lifestyle_events": lifestyle_events,
        }
    else:
        output = sessions

    json_str = json.dumps(output, indent=2, default=str)

    if args.output:
        with open(args.output, "w", encoding="utf-8") as f:
            f.write(json_str)
        print(f"Wrote {len(sessions)} sessions to {args.output}", file=sys.stderr)
    else:
        print(json_str)


if __name__ == "__main__":
    main()
