"""Pydantic models for the Cardio Efficiency Engine.

Spec: docs/product/cardio-efficiency-model.md
These are the *engine* contract shapes — not the HTTP API contract.
The HTTP layer wraps these in app/schemas/workout.py.
"""

from __future__ import annotations

from datetime import date
from typing import Optional

from pydantic import BaseModel


class WorkoutSession(BaseModel):
    id: Optional[str] = None
    user_id: str
    source: str
    source_workout_id: Optional[str] = None
    workout_date: date
    workout_type: str = "running"
    duration_seconds: Optional[int] = None
    distance_m: Optional[float] = None
    elevation_gain_m: float = 0.0
    avg_pace_sec_per_km: Optional[float] = None
    avg_power_w: Optional[float] = None
    avg_hr_bpm: Optional[float] = None
    max_hr_bpm: Optional[float] = None
    hr_first_half_avg: Optional[float] = None
    hr_second_half_avg: Optional[float] = None
    hr_drift_pct: Optional[float] = None
    hrr_60s_bpm: Optional[float] = None
    hrr_120s_bpm: Optional[float] = None
    zone_1_pct: float = 0.0
    zone_2_pct: float = 0.0
    zone_3_pct: float = 0.0
    zone_4_pct: float = 0.0
    zone_5_pct: float = 0.0
    temperature_c: Optional[float] = None
    humidity_pct: Optional[float] = None
    altitude_m: Optional[float] = None
    temp_correction_factor: float = 1.0
    grade_adjusted_pace: Optional[float] = None
    hei_score: Optional[float] = None
    normalized_hei: Optional[float] = None
    aerobic_decoupling_pct: Optional[float] = None
    rpe_score: Optional[int] = None
    training_phase: Optional[str] = None
    is_reference_session: bool = False
    reference_group_id: Optional[str] = None
    exclusion_reason: Optional[str] = None
    is_maf_test: bool = False


class WeeklyEfficiencyInput(BaseModel):
    user_id: str
    week_start_date: date
    sessions: list[WorkoutSession]          # this week's sessions
    prior_weeks: list["WeeklyEfficiencySummary"]  # last 8 weeks for V/A


class WeeklyEfficiencySummary(BaseModel):
    week_start_date: date
    avg_hei: Optional[float]
    avg_normalized_hei: Optional[float]
    adaptation_velocity: Optional[float]
    adaptation_acceleration: Optional[float]
    adaptation_phase: str
    training_phase: Optional[str]
    avg_aerobic_decoupling: Optional[float]
    avg_hrr_60s: Optional[float]
    avg_hr_drift: Optional[float]
    lt1_hr_estimate: Optional[float]
    easy_pct: Optional[float]
    gray_pct: Optional[float]
    hard_pct: Optional[float]
    polarization_index: Optional[float]
    overreaching_score: int
    overreaching_stage: Optional[str]
    active_signal_codes: list[str]
    confidence: str
    confidence_reason: str


WeeklyEfficiencyInput.model_rebuild()
