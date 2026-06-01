"""FIT file parser — converts Garmin FIT files to WorkoutSession dicts.

Spec: docs/product/cardio-efficiency-model.md
Requires: fitparse (added to requirements.txt)
Usage: parse_fit_file(bytes) -> list[dict]  (list of workout session dicts)
"""

from __future__ import annotations

import io
from datetime import date, datetime
from typing import Any

# ---------------------------------------------------------------------------
# Sport type mapping — FIT sport field → workout_sessions.workout_type
# ---------------------------------------------------------------------------

_SPORT_MAP: dict[str, str] = {
    "running": "running",
    "cycling": "cycling",
    "swimming": "swimming",
    "training": "strength",
    "fitness_equipment": "strength",
}


def _map_sport(sport_value: Any) -> str:
    """Map fitparse sport enum/string to workout_sessions.workout_type."""
    if sport_value is None:
        return "other"
    val = str(sport_value).lower()
    return _SPORT_MAP.get(val, "other")


def _safe_float(value: Any) -> float | None:
    """Coerce a fitparse field value to float, returning None on failure."""
    if value is None:
        return None
    try:
        return float(value)
    except (ValueError, TypeError):
        return None


def _safe_int(value: Any) -> int | None:
    """Coerce a fitparse field value to int, returning None on failure."""
    if value is None:
        return None
    try:
        return int(float(value))
    except (ValueError, TypeError):
        return None


def parse_fit_file(data: bytes) -> list[dict]:
    """Parse a Garmin FIT file and return a list of workout session dicts.

    Each dict matches the workout_sessions table schema. Returns one dict per
    session/activity record in the file — most files contain a single session.

    Args:
        data: Raw bytes of the .fit file.

    Returns:
        List of workout session dicts (plain dicts, not Pydantic models).

    Raises:
        ImportError: If fitparse is not installed.
        ValueError: If the FIT file is malformed or unreadable.
    """
    try:
        import fitparse  # noqa: F401 — checked at call time
    except ImportError:
        raise ImportError(
            "fitparse is required to parse FIT files. "
            "Install it with: pip install fitparse>=1.2.0"
        )

    from fitparse import FitFile  # type: ignore[import]

    try:
        fit = FitFile(io.BytesIO(data))
    except Exception as exc:
        raise ValueError(f"Failed to read FIT file: {exc}") from exc

    # -- Collect session-level fields -----------------------------------------
    sessions: list[dict] = []
    lap_records: list[dict] = []
    hr_samples: list[float] = []

    for message in fit.get_messages():
        name = message.name

        if name == "session":
            session_dict = _extract_session_fields(message)
            sessions.append(session_dict)

        elif name == "lap":
            lap_dict = _extract_lap_fields(message)
            lap_records.append(lap_dict)

        elif name == "record":
            hr = _safe_float(message.get_value("heart_rate"))
            if hr is not None:
                hr_samples.append(hr)

    if not sessions:
        # Fallback: if no session message, synthesize from laps + records.
        sessions = [_synthesize_session(lap_records, hr_samples)]

    # -- Attach lap-derived first/second half HR and HRR estimates -------------
    for session_dict in sessions:
        _attach_lap_hr_splits(session_dict, lap_records, hr_samples)

    return sessions


def _extract_session_fields(message: Any) -> dict:
    """Extract workout_sessions schema fields from a FIT session message."""
    sport = _map_sport(message.get_value("sport"))

    start_time_raw = message.get_value("start_time")
    started_at: str | None = None
    workout_date_iso: str = date.today().isoformat()

    if start_time_raw is not None:
        try:
            if isinstance(start_time_raw, datetime):
                dt = start_time_raw
            else:
                # fitparse may return a datetime or a string
                dt = datetime.fromisoformat(str(start_time_raw))
            started_at = dt.isoformat()
            workout_date_iso = dt.date().isoformat()
        except (ValueError, AttributeError):
            pass

    elapsed_time = _safe_float(message.get_value("total_elapsed_time"))
    duration_seconds: int | None = _safe_int(elapsed_time) if elapsed_time is not None else None

    # Distance — FIT stores in meters.
    distance_raw = _safe_float(message.get_value("total_distance"))
    distance_m: float | None = distance_raw  # already in meters

    # Speed → pace conversion.
    avg_speed = _safe_float(message.get_value("avg_speed"))  # m/s
    avg_pace: float | None = None
    if avg_speed is not None and avg_speed > 0:
        avg_pace = 1000.0 / avg_speed  # sec/km

    avg_hr = _safe_float(message.get_value("avg_heart_rate"))
    max_hr = _safe_float(message.get_value("max_heart_rate"))

    # Elevation gain.
    total_ascent = _safe_float(message.get_value("total_ascent"))

    return {
        "source": "fit_file",
        "source_workout_id": None,
        "workout_date": workout_date_iso,
        "workout_type": sport,
        "started_at": started_at,
        "ended_at": None,
        "duration_seconds": duration_seconds,
        "distance_m": distance_m,
        "elevation_gain_m": total_ascent or 0.0,
        "avg_pace_sec_per_km": avg_pace,
        "avg_power_w": _safe_float(message.get_value("avg_power")),
        "avg_hr_bpm": avg_hr,
        "max_hr_bpm": max_hr,
        "hr_first_half_avg": None,
        "hr_second_half_avg": None,
        "hr_drift_pct": None,
        "hrr_60s_bpm": None,
        "hrr_120s_bpm": None,
        "zone_1_pct": 0.0,
        "zone_2_pct": 0.0,
        "zone_3_pct": 0.0,
        "zone_4_pct": 0.0,
        "zone_5_pct": 0.0,
        "temperature_c": _safe_float(message.get_value("avg_temperature")),
        "humidity_pct": None,
        "altitude_m": _safe_float(message.get_value("start_altitude")),
        "temp_correction_factor": 1.0,
        "grade_adjusted_pace": None,
        "hei_score": None,
        "normalized_hei": None,
        "aerobic_decoupling_pct": None,
        "rpe_score": None,
        "training_phase": None,
        "is_reference_session": False,
        "reference_group_id": None,
        "exclusion_reason": None,
        "is_maf_test": False,
        "raw_hr_samples": None,
    }


def _extract_lap_fields(message: Any) -> dict:
    """Extract HR and timing data from a FIT lap message."""
    avg_hr = _safe_float(message.get_value("avg_heart_rate"))
    elapsed = _safe_float(message.get_value("total_elapsed_time"))
    return {
        "avg_hr": avg_hr,
        "elapsed_seconds": elapsed or 0.0,
    }


def _attach_lap_hr_splits(
    session_dict: dict,
    lap_records: list[dict],
    hr_samples: list[float],
) -> None:
    """Compute first/second half HR averages from lap data and attach to session."""
    if not lap_records:
        # Fall back to splitting hr_samples array in half.
        if len(hr_samples) >= 4:
            mid = len(hr_samples) // 2
            first_half = hr_samples[:mid]
            second_half = hr_samples[mid:]
            session_dict["hr_first_half_avg"] = sum(first_half) / len(first_half)
            session_dict["hr_second_half_avg"] = sum(second_half) / len(second_half)
        return

    # Weight laps by elapsed time to split at the temporal midpoint.
    total_time = sum(lap["elapsed_seconds"] for lap in lap_records)
    if total_time <= 0:
        return

    midpoint = total_time / 2.0
    cumulative = 0.0
    first_laps: list[dict] = []
    second_laps: list[dict] = []

    for lap in lap_records:
        cumulative += lap["elapsed_seconds"]
        if cumulative <= midpoint:
            first_laps.append(lap)
        else:
            second_laps.append(lap)

    def _weighted_avg(laps: list[dict]) -> float | None:
        valid = [(l["avg_hr"], l["elapsed_seconds"]) for l in laps if l["avg_hr"] is not None]
        if not valid:
            return None
        total_weight = sum(w for _, w in valid)
        if total_weight <= 0:
            return None
        return sum(hr * w for hr, w in valid) / total_weight

    first_avg = _weighted_avg(first_laps)
    second_avg = _weighted_avg(second_laps)

    if first_avg is not None:
        session_dict["hr_first_half_avg"] = first_avg
    if second_avg is not None:
        session_dict["hr_second_half_avg"] = second_avg

    if first_avg is not None and second_avg is not None and first_avg > 0:
        session_dict["hr_drift_pct"] = (second_avg - first_avg) / first_avg * 100.0


def _synthesize_session(lap_records: list[dict], hr_samples: list[float]) -> dict:
    """Build a minimal session dict when no FIT session message was found."""
    avg_hr: float | None = None
    if hr_samples:
        avg_hr = sum(hr_samples) / len(hr_samples)

    return {
        "source": "fit_file",
        "source_workout_id": None,
        "workout_date": date.today().isoformat(),
        "workout_type": "other",
        "started_at": None,
        "ended_at": None,
        "duration_seconds": None,
        "distance_m": None,
        "elevation_gain_m": 0.0,
        "avg_pace_sec_per_km": None,
        "avg_power_w": None,
        "avg_hr_bpm": avg_hr,
        "max_hr_bpm": max(hr_samples) if hr_samples else None,
        "hr_first_half_avg": None,
        "hr_second_half_avg": None,
        "hr_drift_pct": None,
        "hrr_60s_bpm": None,
        "hrr_120s_bpm": None,
        "zone_1_pct": 0.0,
        "zone_2_pct": 0.0,
        "zone_3_pct": 0.0,
        "zone_4_pct": 0.0,
        "zone_5_pct": 0.0,
        "temperature_c": None,
        "humidity_pct": None,
        "altitude_m": None,
        "temp_correction_factor": 1.0,
        "grade_adjusted_pace": None,
        "hei_score": None,
        "normalized_hei": None,
        "aerobic_decoupling_pct": None,
        "rpe_score": None,
        "training_phase": None,
        "is_reference_session": False,
        "reference_group_id": None,
        "exclusion_reason": None,
        "is_maf_test": False,
        "raw_hr_samples": None,
    }
