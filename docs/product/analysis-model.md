# Analysis Model — NUTRISENSE

> This document defines the analysis architecture, model taxonomy, ML-readiness data strategy, and evidence pipeline for NUTRISENSE. It is the authoritative reference for how analysis is performed and how AI is used. Read before designing any new analysis feature or AI output.

---

## 1. Core Principle

Expert-quality analysis does not come from saying "we use ML" or "we use RAG."

It comes from:
- Valid exercise physiology metrics
- Personal baseline comparison
- Data quality checks
- Conservative interpretation
- Evidence-backed explanation
- Expert-reviewable safety language
- User feedback loops
- ML-ready data collection from day one

**The architecture is:**
```
Professional analysis engine
  + evidence / safety layer
  + AI explanation interface
```

Not: "LLM reads health data and gives advice."

---

## 2. What Research Papers Are For

Research papers are used to build:
- Evidence Library cards
- Metric definitions and interpretation thresholds
- Safe interpretation rules
- Forbidden claim boundaries
- Explanation copy templates
- Professional review workflows

Research papers are **not** used as:
- Raw material for uncontrolled medical/performance advice
- Direct supplement recommendation engine
- Automatic prescription logic
- Free-form LLM knowledge that generates claims without expert review

### Correct pipeline

```
Research / expert knowledge
  → Evidence Cards (curated, reviewed)
  → metric definitions + safe interpretation rules
  → safety copy templates
  → expert review gate
  → AI explanation (grounded, constrained)
```

---

## 3. Four Analysis Models

These are not necessarily ML models at launch. They are **analysis models** — deterministic or statistical engines that produce structured outputs the AI then explains.

### A. Cardio Efficiency Model

> **전체 스펙: `docs/product/cardio-efficiency-model.md`** — 수식, 기준 세션 정의, 적응 사이클 탐지, 자연 실험 설계, DB 스키마 모두 거기에 있다. 이 섹션은 요약만 제공한다.

**Purpose:** 동일 조건 운동에서 사용자가 시간이 지날수록 더 효율적이 되는지 추적. 핵심 질문: "같은 거리·속도를 달릴 때 필요한 심박 범위가 낮아지고 있는가? 그 변화 속도(Velocity)와 가속도(Acceleration)는 어떻게 변하는가?"

**Core metrics:**
- HEI = GAP / avg_hr (Heart Rate Efficiency Index)
- Adaptation Velocity V(t) = Δ(HEI) / Δ(weeks)
- Adaptation Acceleration A(t) = Δ(V) / Δ(weeks) — 심박변화의 가속도
- Aerobic Decoupling — Zone 2 순도 검사 (< 5% = 진짜 Zone 2)
- HR Drift — 세션 내 전/후반 심박 차이
- HRR — 운동 종료 후 60s/120s 심박 강하량
- LT1 HR estimate — Zone 2 천장 이동 추적

**Adaptation cycle detection:** 매주 V/A를 계산해 사이클 단계 분류. 개인 사이클 길이 학습 → 정체 시점 예측.

**Natural experiment:** 보충제·수면·음주 변화 → 개입 전후 V 비교 → 상관 패턴 제시 (인과 주장 금지).

**Data:** `workout_sessions` 테이블 (스키마: `cardio-efficiency-model.md` Section 7). 기준 세션 포함 기준: `cardio-efficiency-model.md` Section 3.

### B. Recovery Risk Model

**Purpose:** Estimate whether recent recovery burden is elevated relative to the user's own personal baseline.

**Signals:**
- Resting HR deviation vs 7-day / 14-day baseline
- HRV (rMSSD) deviation vs baseline
- Sleep debt (minutes short of personal average)
- Activity load increase (acute vs chronic — ATL/CTL ratio)
- Training load proxy (from workout duration × intensity zone)
- Subjective fatigue, stress, soreness inputs
- Missing data confidence penalty

**Output:**
- Recovery state: `normal` / `watch` / `strained` / `elevated_burden`
- Confidence score + missing data reasons
- Top 1–2 contributing factors (as candidates, not causes)

### C. Routine Impact / Factor Association Model

**Purpose:** Compare lifestyle and supplement variables against changes in recovery and efficiency patterns. Identify correlations for user awareness.

**Critical constraint:** This model describes **associations and patterns only**. It never claims causation.

**Variables tracked:**
- Sleep duration and quality
- Caffeine (amount + timing)
- Alcohol (yes/no + volume)
- Hydration proxy
- Meal timing
- Stress level (subjective)
- Supplement start / stop events (magnesium, electrolytes, iron, vitamin D, creatine, omega-3, beta-alanine, caffeine products)
- Medication / condition caution flags

**Allowed output:**
- "During this period, X and Y moved together."
- "This pattern is worth tracking."
- "More data is needed for a meaningful comparison."
- "This does not prove causation — individual variation, training load, and other factors may be involved."

**Forbidden output:**
- "X caused Y."
- "This supplement improved your recovery."
- "Take this supplement to improve performance."

### D. Supplement Stack Safety Model

**Purpose:** Deterministic rule-based analysis of supplement ingredients, daily totals, upper limits, duplicate ingredients, caution flags, and evidence card references.

**Design:** Rule-based and evidence-card-based first. Not ML-driven.

**Rules source:** Per-source rules files (KDCA / NIH / CNS / MHLW) with pharmacist-reviewed caution statements.

**Output:**
- `normal` / `overlap` / `excess` / `caution` per ingredient
- Specific reason code + evidence card reference
- Interaction or condition-based caution flags

---

## 4. ML-Readiness: Data to Collect Now

Even if ML is not implemented at launch, the data schema must be ML-ready from day one. Retrofitting feature engineering is expensive; collecting the right fields from the start is free.

### Daily wearable features

```
date
restingHeartRate
restingHeartRateBaseline (7-day avg)
rhrDeviation (today vs baseline, bpm)
hrvSdnnMs (or rMSSD)
hrvBaseline
hrvDeviationPct
sleepMinutes
sleepDebtMinutes (vs personal average)
activeEnergyKcal
steps
distanceWalkingRunningKm
walkingHeartRateAverage
respiratoryRate
oxygenSaturationPct
dataQuality (see Section 5)
sourceSummary (apple_health / garmin / manual)
```

### Workout session features

```
workout_type
duration_minutes
distance_km
average_pace_sec_per_km
average_heart_rate
max_heart_rate
zone_distribution (z1_pct, z2_pct, z3_pct, z4_pct, z5_pct)
hr_drift_pct (second_half_avg_hr / first_half_avg_hr - 1)
hrr_1min_bpm (HR drop at 1 minute post)
hrr_2min_bpm (HR drop at 2 minutes post)
route_group_id (for comparable session matching)
pace_hr_ratio (avg_pace_sec / avg_hr)
same_hr_pace_score (pace at target HR vs baseline)
same_pace_hr_score (HR at target pace vs baseline)
elevation_gain_m (if available)
temperature_c (if available)
comparable_session (bool — meets threshold for efficiency comparison)
```

### Supplement and lifestyle features

```
-- Per day --
supplement_active_ids (list of active supplement IDs)
ingredient_daily_totals (JSON: ingredient → mg)
supplement_start_stop_events (ingredient, date, action)

-- Key ingredient status flags --
caffeine_intake_mg
caffeine_last_consumed_hour
magnesium_intake_mg
electrolyte_intake_flag (sodium, potassium, magnesium)
creatine_intake_flag
iron_intake_flag
vitamin_d_intake_iu
omega3_intake_mg
beta_alanine_intake_mg

-- Lifestyle --
alcohol_units
hydration_ml_estimate
meal_last_time_hour
stress_level_subjective (1-5)

-- Subjective state (user-reported) --
fatigue_level (1-5)
soreness_level (1-5)
sleep_quality_subjective (1-5)
```

### Feedback labels (critical for future personalization)

```
next_day_fatigue (1-5)
next_day_soreness (1-5)
perceived_recovery (1-5)
workout_completed (bool)
workout_skipped_reason (text)
workout_felt_harder_than_expected (bool)
user_agreed_with_summary (bool)
user_marked_recommendation_useful (bool)
user_flagged_symptom (text, voluntary)
```

These feedback labels are the seed data for future personalized models. Collect them from day one even if the ML pipeline doesn't exist yet.

---

## 5. Data Quality Is First-Class

Every analysis output must carry a data quality object. No analysis is shown without communicating its confidence and what data is missing.

### Required quality fields

```
hasSleepData (bool)
hasHrvData (bool)
hasRestingHeartRateData (bool)
hasWorkoutData (bool)
hasComparableWorkoutData (bool)
hasSupplementStackData (bool)
hasLifestyleLogData (bool)
validDataDays (int)
comparableWorkoutCount (int)
confidence (low / medium / high)
missingDataReasons (list of strings)
```

### When data is insufficient

Never generate advanced analysis on insufficient data. Instead show:
- Which analysis layer is currently available
- What is missing and why it matters
- How many more days / sessions are needed
- "X일 더 기록하면 Zone 2 효율 분석이 가능합니다" — specific, not generic

Minimum thresholds:

| Analysis | Minimum data |
|---|---|
| Daily Signal (Layer 0) | 3 days any data |
| Weekly Trend (Layer 1) | 14 days wearable |
| Precision Analysis (Layer 2) | 4 weeks + 4 comparable workouts |
| Variable Attribution (Layer 3) | 8 weeks + variable event before/after |

---

## 6. When ML Becomes Useful

ML is not required to launch a professional product. The product can feel expert-grade with:
- Good metric definitions and baseline statistics
- Trend analysis with confidence
- Data quality communication
- Evidence-backed interpretation
- Clean UX with progressive disclosure
- Expert-reviewable language

ML becomes useful after sufficient real user data and feedback labels accumulate:

| Future ML use case | Prerequisite |
|---|---|
| Personalized recovery risk prediction | 90+ days per user, feedback labels |
| User-specific sleep loss response model | 60+ days sleep + next-day fatigue labels |
| Adaptation plateau classifier | 12+ weeks workout data per user |
| Workout difficulty prediction | 30+ workout sessions + felt-harder labels |
| User pattern clustering | Cross-user data, privacy-compliant |
| "What to track next" recommender | Engagement + feedback signal |

---

## 7. RAG and LangChain Position

RAG and LangChain are optional implementation tools, not architectural requirements.

**Use RAG only for:** retrieving curated evidence cards and safe explanation templates based on the active analysis context (topics, metrics triggered, supplement stack).

**Do not use RAG to:** let the AI freely search or interpret raw research papers for user-specific advice.

### Correct RAG input (curated only)

- Evidence cards (reviewed, gated)
- Safe explanation copy templates
- Supplement caution notes
- Metric interpretation notes
- Forbidden claim rules

### AI assistant context contract

**Input the AI receives:**
- Deterministic recovery analysis output (Recovery Risk Model)
- Cardio efficiency analysis output (Cardio Efficiency Model)
- Supplement stack analysis (Stack Safety Model)
- Factor association patterns (Routine Impact Model)
- User profile (age, sex, sport, conditions, medications, allergies, pregnancy)
- Lifestyle logs (sleep, alcohol, caffeine, supplement events)
- Retrieved evidence cards (topic-matched)
- Safety constraints and forbidden claim list
- Data quality object

**Output the AI produces:**
- Clear, plain-language explanation of the analysis
- Conservative, uncertainty-aware interpretation
- Evidence-grounded suggestions (only from retrieved cards)
- No diagnosis, no prescription, no supplement causality claim
- Always includes disclaimer block

---

## 8. Evidence Card Structure

Each card must include all of the following fields before it can appear in any user-facing context:

```
topic                  (e.g. "Zone 2 efficiency", "HRV decline", "magnesium and sleep")
related_metrics        (list: e.g. ["pa_hr_ratio", "hrv_rmsd"])
trigger_condition      (when this card is retrieved)
claim                  (the safe, evidence-level-appropriate statement)
recommended_response   (what the AI is allowed to say)
forbidden_response     (what the AI must never say)
supplement_note        (optional; only if supplement is directly relevant)
evidence_level         (A / B / C / expert_opinion)
source_type            (rct / meta_analysis / cohort / guideline / expert_review)
reviewed_by            (pharmacist / sports_scientist / physician)
review_status          (draft / needs_review / reviewed / rejected)
last_reviewed_at       (ISO date)
```

Cards with `review_status != reviewed` are never shown to users.

### Example topic areas

**Recovery:**
- HRV decline (rMSSD-based)
- Resting HR elevation
- Sleep debt
- Training load increase (ATL spike)
- Overtraining early warning pattern

**Cardio efficiency:**
- Zone 2 efficiency improvement
- HR drift pattern
- Adaptation velocity stall
- HRR trend

**Supplement / lifestyle:**
- Caffeine and sleep quality / timing
- Alcohol and HRV / next-day recovery
- Magnesium and sleep / muscle function context
- Electrolytes and endurance cardiac response
- Iron and aerobic capacity / endurance exercise
- Vitamin D and exercise / immune context
- Creatine and strength / power context
- Omega-3 and general inflammation context

---

## 9. Final Architectural Rule

```
Analysis engines (deterministic / statistical)
  ↓
Evidence cards (curated, expert-reviewed)
  ↓
AI explanation layer (grounded, constrained)
  ↓
Expert review gate (for risky claims)
  ↓
User feedback → future personalization data
```

This is what makes NUTRISENSE a professional platform — not the technology stack, but the discipline of separating analysis from explanation, and grounding every claim in reviewed evidence.
