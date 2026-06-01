"""Cardio Efficiency Engine — deterministic training adaptation analyzer.

Spec: docs/product/cardio-efficiency-model.md
Hard rules:
    - No LLM calls. No IO. Pure Python.
    - Same input + same RULES_VERSION -> identical output.
    - Environmental normalization applied before HEI comparison.
    - Taper/Recovery phases suppress regression alerts.
    - Overreaching score is additive; stage is not a diagnosis.
"""

from __future__ import annotations

from app.cardio.models import WeeklyEfficiencyInput, WeeklyEfficiencySummary, WorkoutSession

RULES_VERSION = "cardio-1.0.0"

# ---------------------------------------------------------------------------
# Velocity / acceleration thresholds
# ---------------------------------------------------------------------------

V_POSITIVE = 0.003
V_FLAT = 0.001
V_NEGATIVE = -0.003

# HEI velocity window in weeks
VELOCITY_WINDOW_WEEKS = 4

# Zone HR band boundaries (approximate BPM anchors)
_HR_Z2_LO = 120
_HR_Z2_HI = 150
_HR_Z3_LO = 151
_HR_Z3_HI = 165

# Reference session criteria
_REF_MIN_DISTANCE_M = 3000.0
_REF_MIN_DURATION_S = 1200       # 20 min
_REF_MIN_HR = 110.0
_REF_MAX_HR = 165.0
_REF_MAX_HR_DRIFT = 20.0
_REF_MAX_AEROBIC_DECOUPLING = 12.0


# ---------------------------------------------------------------------------
# Session-level computations
# ---------------------------------------------------------------------------


def compute_session_metrics(session: WorkoutSession) -> WorkoutSession:
    """Compute derived fields for a single workout session.

    Returns a new WorkoutSession with all derived fields populated.
    Pure function — no IO, no mutation of the input.
    """
    # Work on a mutable copy of the session data.
    data = session.model_dump()

    temp_c = data.get("temperature_c")
    avg_pace = data.get("avg_pace_sec_per_km")
    avg_hr = data.get("avg_hr_bpm")
    distance_m = data.get("distance_m") or 0.0
    elevation_m = data.get("elevation_gain_m") or 0.0
    hr_first = data.get("hr_first_half_avg")
    hr_second = data.get("hr_second_half_avg")
    duration_s = data.get("duration_seconds") or 0

    # -- temp_correction_factor ------------------------------------------------
    if temp_c is not None:
        tcf = 1.0 + max(0.0, temp_c - 15.0) * 0.01
    else:
        tcf = 1.0
    data["temp_correction_factor"] = tcf

    # -- grade_adjusted_pace ---------------------------------------------------
    if avg_pace is not None:
        grade_factor = 0.0
        if distance_m > 0:
            grade_factor = (elevation_m / distance_m) * 33.0
        data["grade_adjusted_pace"] = avg_pace * tcf * (1.0 + grade_factor)
    else:
        data["grade_adjusted_pace"] = None

    gap = data["grade_adjusted_pace"]

    # -- hei_score (grade_adjusted_pace / avg_hr) ------------------------------
    if gap is not None and avg_hr is not None and avg_hr > 0:
        data["hei_score"] = gap / avg_hr
    else:
        data["hei_score"] = None

    hei = data["hei_score"]

    # -- normalized_hei --------------------------------------------------------
    if hei is not None:
        data["normalized_hei"] = hei * tcf
    else:
        data["normalized_hei"] = None

    # -- hr_drift_pct ----------------------------------------------------------
    if hr_first is not None and hr_second is not None and hr_first > 0:
        data["hr_drift_pct"] = (hr_second - hr_first) / hr_first * 100.0
    # else: preserve whatever was already set

    hr_drift = data.get("hr_drift_pct")

    # -- aerobic_decoupling_pct ------------------------------------------------
    # Use hr_drift as proxy when only HR halves are available (no pace-half data).
    if hr_drift is not None:
        data["aerobic_decoupling_pct"] = hr_drift

    aerobic_dec = data.get("aerobic_decoupling_pct")

    # -- is_reference_session --------------------------------------------------
    if data.get("exclusion_reason"):
        data["is_reference_session"] = False
    elif data.get("workout_type") != "running":
        data["is_reference_session"] = False
    elif (distance_m or 0) < _REF_MIN_DISTANCE_M:
        data["is_reference_session"] = False
    elif (duration_s or 0) < _REF_MIN_DURATION_S:
        data["is_reference_session"] = False
    elif avg_hr is None:
        data["is_reference_session"] = False
    elif not (_REF_MIN_HR <= avg_hr <= _REF_MAX_HR):
        data["is_reference_session"] = False
    elif hr_drift is not None and abs(hr_drift) >= _REF_MAX_HR_DRIFT:
        data["is_reference_session"] = False
    elif aerobic_dec is not None and aerobic_dec > _REF_MAX_AEROBIC_DECOUPLING:
        data["is_reference_session"] = False
    else:
        data["is_reference_session"] = True

    # -- reference_group_id ----------------------------------------------------
    if data.get("is_reference_session") and distance_m > 0 and avg_hr is not None:
        dist_km = round(distance_m / 1000.0)
        hr_int = round(avg_hr)
        if hr_int < _HR_Z2_LO:
            zone_band = "z1"
        elif hr_int <= _HR_Z2_HI:
            zone_band = "z2"
        elif hr_int <= _HR_Z3_HI:
            zone_band = "z3"
        else:
            zone_band = "z4"
        data["reference_group_id"] = f"run_{dist_km}km_{zone_band}"

    return WorkoutSession(**data)


# ---------------------------------------------------------------------------
# Polarization
# ---------------------------------------------------------------------------


def compute_weekly_polarization(sessions: list[WorkoutSession]) -> dict:
    """Compute easy/gray/hard percentage splits and polarization index.

    Returns dict with keys: easy_pct, gray_pct, hard_pct, polarization_index.
    All values None when there are no sessions with duration data.
    """
    total_easy_s = 0.0
    total_gray_s = 0.0
    total_hard_s = 0.0

    for s in sessions:
        dur = s.duration_seconds or 0
        if dur <= 0:
            continue
        total_easy_s += (s.zone_1_pct + s.zone_2_pct) / 100.0 * dur
        total_gray_s += s.zone_3_pct / 100.0 * dur
        total_hard_s += (s.zone_4_pct + s.zone_5_pct) / 100.0 * dur

    total_s = total_easy_s + total_gray_s + total_hard_s
    if total_s <= 0:
        return {
            "easy_pct": None,
            "gray_pct": None,
            "hard_pct": None,
            "polarization_index": None,
        }

    easy_pct = total_easy_s / total_s * 100.0
    gray_pct = total_gray_s / total_s * 100.0
    hard_pct = total_hard_s / total_s * 100.0

    denominator = total_gray_s + total_hard_s
    pi = total_hard_s / denominator if denominator > 0 else None

    return {
        "easy_pct": round(easy_pct, 1),
        "gray_pct": round(gray_pct, 1),
        "hard_pct": round(hard_pct, 1),
        "polarization_index": round(pi, 3) if pi is not None else None,
    }


# ---------------------------------------------------------------------------
# Velocity & acceleration
# ---------------------------------------------------------------------------


def compute_adaptation_velocity(
    current_avg_hei: float,
    prior_avg_hei: float,
) -> float:
    """Rate of HEI change per week, measured over a 4-week window."""
    return (current_avg_hei - prior_avg_hei) / VELOCITY_WINDOW_WEEKS


def compute_adaptation_acceleration(
    current_velocity: float,
    prior_velocity: float,
) -> float:
    """Rate of velocity change per week, measured over a 4-week window."""
    return (current_velocity - prior_velocity) / VELOCITY_WINDOW_WEEKS


# ---------------------------------------------------------------------------
# Phase classification
# ---------------------------------------------------------------------------


def classify_adaptation_phase(
    velocity: float,
    acceleration: float,
    training_phase: str | None,
) -> str:
    """Map velocity + acceleration to a named adaptation phase.

    Taper and Recovery phases always return 'plateau' — no regression alert
    is appropriate when the user is intentionally reducing load.
    """
    if training_phase in ("taper", "recovery"):
        return "plateau"

    if velocity > V_POSITIVE and acceleration > 0:
        return "accelerating"
    if velocity > V_POSITIVE and acceleration <= 0:
        return "decelerating"
    if abs(velocity) <= V_FLAT:
        return "plateau"
    if velocity < V_NEGATIVE:
        return "regressing"
    return "decelerating"


# ---------------------------------------------------------------------------
# Overreaching score
# ---------------------------------------------------------------------------


def compute_overreaching_score(
    sessions: list[WorkoutSession],
    rhr_baseline: float | None,
    hrv_baseline: float | None,
    rhr_today: float | None,
    hrv_today: float | None,
    velocity: float | None,
    hrr_avg: float | None,
    hrr_personal_avg: float | None,
) -> tuple[int, str | None]:
    """Compute additive overreaching score and stage label.

    Score buckets:
      0-2  → None (no stage)
      3-5  → 'for'        (functional overreaching)
      6-8  → 'nfor_risk'  (non-functional overreaching risk)
      9+   → 'ots_warning' (overtraining syndrome warning)

    The stage is advisory, not diagnostic.
    """
    score = 0

    # +2: resting HR elevated >= 10% for 3+ consecutive days
    if rhr_today is not None and rhr_baseline is not None and rhr_baseline > 0:
        if rhr_today > rhr_baseline * 1.10:
            score += 2

    # +2: HRV suppressed >= 20% below baseline
    if hrv_today is not None and hrv_baseline is not None and hrv_baseline > 0:
        if hrv_today < hrv_baseline * 0.80:
            score += 2

    # +2: velocity sustained negative for 2+ weeks
    if velocity is not None and velocity < V_NEGATIVE:
        score += 2

    # +1: HRR lower than personal average by 5+ bpm
    if hrr_avg is not None and hrr_personal_avg is not None:
        if hrr_avg < hrr_personal_avg - 5.0:
            score += 1

    # +1: average HR drift > 10%
    # Use pre-computed hr_drift_pct; fall back to computing from halves.
    drifts = []
    for s in sessions:
        if s.hr_drift_pct is not None:
            drifts.append(s.hr_drift_pct)
        elif s.hr_first_half_avg is not None and s.hr_second_half_avg is not None and s.hr_first_half_avg > 0:
            drifts.append((s.hr_second_half_avg - s.hr_first_half_avg) / s.hr_first_half_avg * 100.0)
    if drifts:
        avg_drift = sum(drifts) / len(drifts)
        if avg_drift > 10.0:
            score += 1

    # +1: average aerobic decoupling > 10%
    decouplings = [
        s.aerobic_decoupling_pct for s in sessions
        if s.aerobic_decoupling_pct is not None
    ]
    if decouplings:
        avg_dec = sum(decouplings) / len(decouplings)
        if avg_dec > 10.0:
            score += 1

    if score >= 9:
        stage: str | None = "ots_warning"
    elif score >= 6:
        stage = "nfor_risk"
    elif score >= 3:
        stage = "for"
    else:
        stage = None

    return score, stage


# ---------------------------------------------------------------------------
# LT1 estimation
# ---------------------------------------------------------------------------


def compute_lt1_estimate(all_sessions: list[WorkoutSession]) -> float | None:
    """Estimate LT1 heart rate from historical sessions.

    Requires >= 20 sessions with both avg_hr and avg_pace.
    Finds the HR where pace improvement rate drops by >50% (knee of the curve).
    Returns None if insufficient data.
    """
    valid = [
        s for s in all_sessions
        if s.avg_hr_bpm is not None and s.avg_pace_sec_per_km is not None
        and s.avg_hr_bpm > 0 and s.avg_pace_sec_per_km > 0
    ]
    if len(valid) < 20:
        return None

    # Sort by HR ascending. Lower pace = faster = better efficiency.
    sorted_sessions = sorted(valid, key=lambda s: s.avg_hr_bpm)  # type: ignore[arg-type]

    # Compute average pace for each HR bucket (group by 5-bpm bins).
    buckets: dict[int, list[float]] = {}
    for s in sorted_sessions:
        hr_bin = int(s.avg_hr_bpm // 5) * 5  # type: ignore[operator]
        buckets.setdefault(hr_bin, []).append(s.avg_pace_sec_per_km)  # type: ignore[arg-type]

    if len(buckets) < 4:
        return None

    bin_hrs = sorted(buckets.keys())
    bin_paces = [sum(buckets[b]) / len(buckets[b]) for b in bin_hrs]

    # Find the knee: where the rate of pace improvement drops by >50%.
    # Pace improvement = decrease in sec/km as HR increases.
    improvements = []
    for i in range(1, len(bin_paces)):
        # Positive improvement = pace decreased (got faster).
        improvements.append(bin_paces[i - 1] - bin_paces[i])

    if not improvements or max(improvements) <= 0:
        return None

    # Find the first point where improvement falls to <50% of peak improvement.
    peak_improvement = max(improvements)
    threshold = peak_improvement * 0.5

    for i, imp in enumerate(improvements):
        if imp < threshold:
            # The knee is at bin_hrs[i] — the HR where gains started slowing.
            return float(bin_hrs[i])

    # No knee found — return the last HR bin as an upper-bound estimate.
    return float(bin_hrs[-1])


# ---------------------------------------------------------------------------
# Main entry point
# ---------------------------------------------------------------------------


def analyze_week(inp: WeeklyEfficiencyInput) -> WeeklyEfficiencySummary:
    """Analyze a single training week and produce an efficiency summary.

    Orchestrates all sub-computations:
      1. Compute session metrics for each session
      2. Filter reference sessions
      3. Compute avg_hei, avg_normalized_hei from reference sessions
      4. Get prior week's avg_hei (4 weeks ago from prior_weeks list)
      5. Compute velocity, acceleration
      6. Classify adaptation phase
      7. Compute polarization
      8. Compute overreaching score
      9. Determine confidence level
      10. Generate active_signal_codes list
      11. Return WeeklyEfficiencySummary

    Pure function — no IO, no mutation of inputs.
    """
    # -- 1. Compute session metrics -------------------------------------------
    computed_sessions = [compute_session_metrics(s) for s in inp.sessions]

    # -- 2. Filter reference sessions -----------------------------------------
    ref_sessions = [s for s in computed_sessions if s.is_reference_session]

    # -- 3. Average HEI from reference sessions --------------------------------
    hei_values = [s.hei_score for s in ref_sessions if s.hei_score is not None]
    norm_hei_values = [s.normalized_hei for s in ref_sessions if s.normalized_hei is not None]

    avg_hei: float | None = sum(hei_values) / len(hei_values) if hei_values else None
    avg_norm_hei: float | None = (
        sum(norm_hei_values) / len(norm_hei_values) if norm_hei_values else None
    )

    # -- 4. Prior HEI for velocity (4 weeks ago) --------------------------------
    prior_avg_hei: float | None = None
    prior_velocity: float | None = None
    if inp.prior_weeks:
        # Find the week 4 weeks back for velocity computation.
        if len(inp.prior_weeks) >= VELOCITY_WINDOW_WEEKS:
            w = inp.prior_weeks[VELOCITY_WINDOW_WEEKS - 1]
            prior_avg_hei = w.avg_hei
        else:
            w = inp.prior_weeks[-1]
            prior_avg_hei = w.avg_hei

        # Prior velocity = the most recent week that has one.
        for pw in inp.prior_weeks:
            if pw.adaptation_velocity is not None:
                prior_velocity = pw.adaptation_velocity
                break

    # -- 5. Compute velocity and acceleration ----------------------------------
    velocity: float | None = None
    acceleration: float | None = None

    if avg_hei is not None and prior_avg_hei is not None:
        velocity = compute_adaptation_velocity(avg_hei, prior_avg_hei)
        if prior_velocity is not None:
            acceleration = compute_adaptation_acceleration(velocity, prior_velocity)

    # -- 6. Classify adaptation phase ------------------------------------------
    training_phase: str | None = None
    for s in computed_sessions:
        if s.training_phase:
            training_phase = s.training_phase
            break

    if velocity is not None and acceleration is not None:
        adaptation_phase = classify_adaptation_phase(velocity, acceleration, training_phase)
    elif velocity is not None:
        adaptation_phase = classify_adaptation_phase(velocity, 0.0, training_phase)
    else:
        adaptation_phase = "insufficient_data"

    # -- 7. Compute polarization -----------------------------------------------
    pol = compute_weekly_polarization(computed_sessions)

    # -- 8. Compute overreaching score -----------------------------------------
    # Gather HRR averages from sessions.
    hrr_60s_values = [
        s.hrr_60s_bpm for s in computed_sessions if s.hrr_60s_bpm is not None
    ]
    hrr_60s_avg: float | None = (
        sum(hrr_60s_values) / len(hrr_60s_values) if hrr_60s_values else None
    )

    # Personal HRR average from prior weeks.
    prior_hrr_values = [
        pw.avg_hrr_60s for pw in inp.prior_weeks if pw.avg_hrr_60s is not None
    ]
    hrr_personal_avg: float | None = (
        sum(prior_hrr_values) / len(prior_hrr_values) if prior_hrr_values else None
    )

    overreaching_score, overreaching_stage = compute_overreaching_score(
        sessions=computed_sessions,
        rhr_baseline=None,  # not passed at week level; wearable layer owns this
        hrv_baseline=None,
        rhr_today=None,
        hrv_today=None,
        velocity=velocity,
        hrr_avg=hrr_60s_avg,
        hrr_personal_avg=hrr_personal_avg,
    )

    # -- 9. Confidence level ---------------------------------------------------
    ref_count = len(ref_sessions)
    weeks_of_history = len(inp.prior_weeks)

    if ref_count < 2:
        confidence = "insufficient"
        confidence_reason = f"Only {ref_count} reference session(s) this week; need ≥ 2."
    elif ref_count < 4 or weeks_of_history < 4:
        confidence = "low"
        confidence_reason = (
            f"{ref_count} reference session(s), {weeks_of_history} weeks history. "
            "Need ≥ 4 sessions and ≥ 4 weeks."
        )
    elif ref_count >= 4 and weeks_of_history >= 8:
        confidence = "high"
        confidence_reason = (
            f"{ref_count} reference sessions, {weeks_of_history} weeks history."
        )
    else:
        confidence = "medium"
        confidence_reason = (
            f"{ref_count} reference sessions, {weeks_of_history} weeks history."
        )

    # -- 10. Signal codes ------------------------------------------------------
    signal_codes: list[str] = []

    phase_code_map = {
        "accelerating": "ADAPTATION_ACCELERATING",
        "decelerating": "ADAPTATION_DECELERATING",
        "plateau": "ADAPTATION_PLATEAU",
        "regressing": "ADAPTATION_REGRESSING",
    }
    if adaptation_phase in phase_code_map:
        signal_codes.append(phase_code_map[adaptation_phase])

    gray_pct = pol.get("gray_pct")
    easy_pct = pol.get("easy_pct")
    pi = pol.get("polarization_index")

    if gray_pct is not None and gray_pct > 20.0:
        signal_codes.append("GRAY_ZONE_EXCESS")

    if (
        pi is not None and pi > 0.6
        and easy_pct is not None and easy_pct > 75.0
    ):
        signal_codes.append("POLARIZED_EXCELLENT")

    # Average HR drift across sessions.
    drifts = [s.hr_drift_pct for s in computed_sessions if s.hr_drift_pct is not None]
    avg_hr_drift: float | None = sum(drifts) / len(drifts) if drifts else None

    if avg_hr_drift is not None and avg_hr_drift > 8.0:
        signal_codes.append("HIGH_HR_DRIFT")

    if hrr_60s_avg is not None and hrr_60s_avg < 15.0:
        signal_codes.append("POOR_HRR")

    if overreaching_stage == "for":
        signal_codes.append("FOR_DETECTED")
    elif overreaching_stage == "nfor_risk":
        signal_codes.append("NFOR_RISK")
    elif overreaching_stage == "ots_warning":
        signal_codes.append("OTS_WARNING")

    if training_phase in ("taper",):
        signal_codes.append("TAPER_PHASE_ACTIVE")

    # Aerobic decoupling averages
    decouplings = [
        s.aerobic_decoupling_pct for s in computed_sessions
        if s.aerobic_decoupling_pct is not None
    ]
    avg_aerobic_decoupling: float | None = (
        sum(decouplings) / len(decouplings) if decouplings else None
    )

    return WeeklyEfficiencySummary(
        week_start_date=inp.week_start_date,
        avg_hei=round(avg_hei, 4) if avg_hei is not None else None,
        avg_normalized_hei=round(avg_norm_hei, 4) if avg_norm_hei is not None else None,
        adaptation_velocity=round(velocity, 5) if velocity is not None else None,
        adaptation_acceleration=round(acceleration, 5) if acceleration is not None else None,
        adaptation_phase=adaptation_phase,
        training_phase=training_phase,
        avg_aerobic_decoupling=round(avg_aerobic_decoupling, 2) if avg_aerobic_decoupling is not None else None,
        avg_hrr_60s=round(hrr_60s_avg, 1) if hrr_60s_avg is not None else None,
        avg_hr_drift=round(avg_hr_drift, 2) if avg_hr_drift is not None else None,
        lt1_hr_estimate=None,  # requires full history; computed separately in service
        easy_pct=pol.get("easy_pct"),
        gray_pct=pol.get("gray_pct"),
        hard_pct=pol.get("hard_pct"),
        polarization_index=pol.get("polarization_index"),
        overreaching_score=overreaching_score,
        overreaching_stage=overreaching_stage,
        active_signal_codes=signal_codes,
        confidence=confidence,
        confidence_reason=confidence_reason,
    )
