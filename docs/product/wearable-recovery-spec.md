# Wearable Recovery — Specification

> Created 2026-05-04 as part of the direction pivot. This is the canonical spec for the wearable-data ingestion + recovery analysis path. It sits **above** the OCR sub-pipeline in the system, not next to it.

## Scope

This document defines:
- which wearable signals NUTRISENSE consumes
- the deterministic recovery analyzer's contract (input / output / never-do)
- per-user baseline computation
- caution-signal vocabulary the analyzer emits
- how recent subjective state is folded into the recovery picture
- privacy / retention rules for biometric data

It does NOT define:
- AI prompt content (see `.claude/agents/ai-condition-assistant.md` once added)
- HealthKit OAuth UX (see `mobile-ui.md` recovery screens once added)
- Storage schema details (see `domain-model.md` and `system-architecture.md` once updated)

## Supported signals

**P0 (first-open, Apple HealthKit only):**

| Signal | HealthKit type | Notes |
|---|---|---|
| Sleep duration + stages | `HKCategoryTypeIdentifierSleepAnalysis` | Required for sleep-deficit detection |
| Heart rate (continuous) | `HKQuantityTypeIdentifierHeartRate` | Sampled to per-day series |
| Resting heart rate | `HKQuantityTypeIdentifierRestingHeartRate` | Primary recovery indicator |
| Heart rate variability | `HKQuantityTypeIdentifierHeartRateVariabilitySDNN` | Primary recovery indicator |
| Workouts | `HKWorkoutType` | Type, duration, intensity proxy (avg HR / kCal) |
| Respiration (optional) | `HKQuantityTypeIdentifierRespiratoryRate` | Best-effort; absent on older watches |

**Out-of-scope at first-open:**
- VO2max
- Blood oxygen / SpO2
- Body temperature deltas
- Garmin / Strava / Oura / Whoop adapters (deferred)

## Per-user baseline

Baselines are computed per-user, not against population norms.

- **Window**: rolling 28-day window for resting HR / HRV / sleep duration. 7-day window for training-load proxy.
- **Statistic**: median + interquartile range. Mean + std-dev is rejected because resting HR / HRV distributions are skewed.
- **Cold start**: until the user has ≥7 days of data for the **core** signals, the analyzer returns `recovery_status = "insufficient_data"` and surfaces "not enough data yet" UI.
- **Progressive enhancement (recovery-1.2.0, 2026-06-29)**: only the **core** signals — resting HR + HRV — are required for a reading. Enhancing signals (sleep, training-load, respiration) never block a reading; when missing they are listed in `missing_data_warnings` (so the client shows an enrichment nudge) and raise `uncertainty_level` rather than forcing `insufficient_data`. Missing sleep bumps uncertainty one level. See `recovery-dashboard-design.md`.
- **Recompute cadence**: nightly, server-side; a fresh wearable sync triggers a recompute on demand.

## Recovery analyzer contract

### Input

```json
{
  "user_id": "<uuid>",
  "as_of": "<ISO8601 date>",
  "metrics": {
    "resting_hr_bpm":   {"today": 56, "baseline_p50": 52, "baseline_iqr": [50, 55]},
    "hrv_sdnn_ms":      {"today": 42, "baseline_p50": 58, "baseline_iqr": [54, 64]},
    "sleep_hours":      {"today": 6.1, "baseline_p50": 7.4, "baseline_iqr": [7.0, 7.8]},
    "training_load_7d": {"today": 720, "baseline_p50": 480, "baseline_iqr": [420, 540]}
  },
  "recent_state": {
    "fatigue":             true,
    "poor_sleep":          true,
    "stress":              false,
    "soreness":            true,
    "low_appetite":        false
  },
  "missing_signals": ["respiration"]
}
```

### Output

```json
{
  "recovery_status": "strained" | "balanced" | "fresh" | "insufficient_data",
  "uncertainty_level": "low" | "medium" | "high",
  "caution_signals": [
    {"code": "RHR_ELEVATED",         "delta_pct": 7.7, "severity": "caution"},
    {"code": "HRV_DECREASED",        "delta_pct": -27.6, "severity": "caution"},
    {"code": "SLEEP_DEFICIT",        "delta_hours": -1.3, "severity": "caution"},
    {"code": "TRAINING_LOAD_SPIKE",  "delta_pct": 50.0, "severity": "info"}
  ],
  "suggested_focus_areas": ["sleep", "hydration", "training_intensity"],
  "subjective_state_alignment": "consistent" | "divergent" | "neutral",
  "missing_data_warnings": ["respiration_unavailable"],
  "rules_version": "recovery-1.0.0"
}
```

### Caution-signal vocabulary

| Code | Trigger | Severity default |
|---|---|---|
| `RHR_ELEVATED` | Today's RHR > baseline_p75 + 5% | caution |
| `RHR_HIGHLY_ELEVATED` | Today's RHR > baseline_p75 + 12% | caution (review urgency) |
| `HRV_DECREASED` | Today's HRV < baseline_p25 - 15% | caution |
| `HRV_HIGHLY_DECREASED` | Today's HRV < baseline_p25 - 30% | caution (review urgency) |
| `SLEEP_DEFICIT` | Today's sleep < baseline_p25 - 1.0h | caution |
| `SLEEP_SEVERE_DEFICIT` | Today's sleep < baseline_p25 - 2.0h | caution (review urgency) |
| `TRAINING_LOAD_SPIKE` | 7-day load > baseline_p75 + 30% | info |
| `TRAINING_LOAD_SURGE` | 7-day load > baseline_p75 + 60% | caution |
| `RESPIRATION_ELEVATED` | (optional) respiration > baseline + 15% | info |
| `BASELINE_INCOMPLETE` | <14 days of history | info |

## 심박 여유 (Cardiac Reserve) — 핵심 복합 신호

> Added 2026-05-19. 이 신호가 오늘 훈련 판단의 가장 중요한 근거입니다.

**정의**: 안정시 심박(RHR, 수면 중 측정)과 역치 심박(LT HR) 또는 최대 심박(Max HR) 사이의 간격.

```
심박 여유 = 역치 심박 − 안정시 심박
         (또는 최대 심박 − 안정시 심박, Karvonen HR Reserve)

예) 안정시 52bpm, 역치 171bpm → 여유 119bpm  ← 충분, 고강도 가능
예) 안정시 63bpm, 역치 163bpm → 여유 100bpm  ← 좁아짐, 회복 우선
```

**왜 단독 지표보다 강력한가**:
- RHR 단독: 탈수·발열·수면 부족 등 다양한 원인에 반응 → 맥락 부족
- HRV 단독: 스트레스·알코올·훈련 부하 등이 혼재 → 단독 해석 어려움
- **심박 여유**: RHR이 올라가면서 동시에 LT HR이 내려갈 때 → 과훈련 또는 심각한 피로의 가장 명확한 복합 신호

**신호 코드**:

| Code | 트리거 | 의미 |
|---|---|---|
| `CARDIAC_RESERVE_NARROW` | (LT HR − RHR) < 7일 평균 − 10bpm | 심박 여유 갑자기 좁아짐 → 훈련 강도 낮추거나 휴식 |
| `CARDIAC_RESERVE_WIDENING` | (LT HR − RHR) > 28일 평균 + 5bpm, 추세 ≥2주 | 적응 중 → 심박 여유 넓어지고 있음, 긍정 신호 |

**훈련 판단 로직 (P0 + P1 통합)**:

```
recovery_status 결정 입력:
  P0: RHR, HRV, 수면, 훈련 부하
  P1: 심박 여유 (CARDIAC_RESERVE_NARROW / WIDENING)

fresh    ← P0 신호 모두 정상 + 심박 여유 충분 또는 넓어지는 중
balanced ← P0 신호 1개 소폭 이탈 또는 심박 여유 소폭 축소
strained ← P0 신호 2개 이상 이탈 또는 CARDIAC_RESERVE_NARROW 발생
```

**사용자에게 전달하는 방식**:
- "오늘 훈련 판단: 고강도 가능 / 가볍게 / 회복 우선"
- 근거 1줄: "심박 여유 충분 · HRV 정상" / "심박 여유 좁아짐 · 안정시 심박↑"
- 처방이 아닌 판단 지원 — "적합한 컨디션으로 보입니다" 프레임 유지

## Subjective state alignment

The analyzer compares the deterministic caution signals to the user's reported recent state. Three outcomes:

- `consistent` — wearable signals point to strain AND user reports fatigue / poor sleep / stress / soreness. Confidence in the "strained" read is higher.
- `divergent` — wearable signals are clean but user reports strain (or vice versa). Recovery analysis flags `subjective_state_alignment = divergent`; AI assistant must call this out and suggest other contributing factors.
- `neutral` — neither signal points anywhere unusual.

The alignment field is part of the AI assistant context but does NOT change the deterministic `recovery_status`.

## Absolute rules

1. **AI is not the recovery analyzer.** This module is deterministic. AI only receives the analyzer output.
2. **The user's baseline is the reference, not population norms.** No "your HRV is low for your age" framing.
3. **Insufficient data = explicit `insufficient_data` status.** Never fabricate a recovery score.
4. **Missing signals are reported, not silently ignored.** `missing_data_warnings[]` is non-optional output.
5. **Severity flags are ordinal, not numeric.** The analyzer emits `info` / `caution` only — no "danger" tier exists at this layer (medical urgency belongs to the safety review process, not the recovery analyzer).
6. **The analyzer never writes user-facing copy.** It emits codes; the AI / safety-copy layer renders them.

## Privacy & retention

- Raw biometric samples (HR per minute, sleep stages per minute) live only on-device in HealthKit. The backend never receives raw streams.
- The mobile app computes per-day rollups (median RHR, median HRV, total sleep, workout summaries) and POSTs only those rollups to the backend.
- The backend persists per-day rollups in `wearable_daily_metrics` and per-day baselines / analyzer outputs in `recovery_summaries`. Default retention: 365 days, configurable.
- The user can revoke HealthKit permission at any time; on revoke, future syncs stop and the user can request deletion of historical rollups via Profile → Data.

## Failure modes

| Mode | Detection | User-facing message |
|---|---|---|
| HealthKit permission denied | Mobile reports denied scope | "We can't read recovery data without HealthKit access. You can still use stack analysis." |
| HealthKit partial scope (e.g. no HRV) | Mobile reports per-type scope | "Some signals are missing — recovery accuracy improves once HRV is enabled." |
| <7 days of history | Baseline insufficient | "Not enough data yet. Recovery readings start after about a week of wearing your watch." |
| Backend unreachable | Mobile fetch fails | Cached recovery read shown if <24h old, otherwise empty state |
| Unrealistic values (e.g. RHR=0) | Analyzer guard rails | Day excluded from baseline; missing-data warning surfaced |

## P1 — Advanced fitness metrics (runner persona)

> Added 2026-05-19. These signals are not required for first-open but are the most important P1 unlock for the advanced runner persona (see `docs/product/runner-persona.md`). They represent the primary premium differentiation gap vs Apple Health and Garmin Connect.

These metrics are computable from data Apple Watch / Garmin already collect. The gap is interpretation and trend surfacing — not new sensor requirements.

### Pa:Hr — Pace-to-Heart-Rate ratio (running economy)

**What it measures**: Running economy. The same HR producing a faster pace = aerobic efficiency improving.

**Source data**: Workout sessions with GPS pace + HR. HealthKit type: `HKWorkoutType` + `HKQuantityTypeIdentifierHeartRate` per-workout samples.

**Computation**: For each outdoor run at aerobic intensity (HR 130–155 bpm target zone), compute `pace_min_per_km / hr_bpm`. Average per week. Trend over 4–8 week rolling window.

**Signal codes emitted:**
- `PA_HR_IMPROVING` — 4-week Pa:Hr trend improving ≥3%
- `PA_HR_STALLED` — 4-week Pa:Hr flat despite training load
- `PA_HR_DEGRADING` — Pa:Hr worsening, possible fatigue or overtraining

**User-facing value**: "At the same effort level, you're running faster than 6 weeks ago." — without prescriptive framing.

---

### HRR — Heart Rate Recovery (post-exercise)

**What it measures**: Cardiovascular fitness and autonomic recovery capacity. HRR = HR at workout end − HR 60 seconds later.

**Source data**: `HKQuantityTypeIdentifierHeartRate` samples in the first 60–90s after workout end (HKWorkout.endDate).

**Computation**: Per-workout HRR (bpm drop). Weekly average. Rolling 4-week trend.

**Signal codes emitted:**
- `HRR_IMPROVING` — weekly average HRR increasing ≥2 bpm/week over 4 weeks
- `HRR_STALLED` — plateau in HRR despite training load
- `HRR_DECREASED` — HRR worsening, possible fatigue accumulation

**User-facing value**: "Your heart rate is recovering faster after workouts — a consistent fitness adaptation signal."

---

### VO2max trend (training block effectiveness)

**What it measures**: Maximum aerobic capacity trend across training periods. Not just today's number — which training phase drove the improvement.

**Source data**: `HKQuantityTypeIdentifierVO2Max` (Apple Watch provides this natively). Garmin via export.

**Computation**: Weekly VO2max readings. Segment by training block (user-labeled or auto-detected from load patterns). Attribute improvement delta to phase.

**Signal codes emitted:**
- `VO2MAX_IMPROVING` — upward trend ≥0.5 ml/kg/min over 4 weeks
- `VO2MAX_PLATEAU` — flat for 4+ weeks despite training
- `TRAINING_BLOCK_EFFECTIVE` — VO2max gain ≥1.5 ml/kg/min in a 4-week block

**User-facing value**: "Your aerobic capacity has improved since your base phase. Intensity training (weeks 5–8) drove the biggest gains."

---

### Cardiac drift — long-run aerobic efficiency

**What it measures**: HR rise during a sustained-pace long run. Less drift = better aerobic base. Comparing before/after an 8-week training block is a direct measure of endurance adaptation.

**Source data**: Per-km HR from long run workout sessions (distance ≥15 km). GPS pace + per-interval HR samples.

**Computation**: For long runs at controlled pace, compute HR at km 5 and HR at km 15 (or 20). Drift = HR_km15 − HR_km5. Compare drift across equivalent-distance runs over time.

**Signal codes emitted:**
- `CARDIAC_DRIFT_REDUCED` — drift decreasing over training block (positive adaptation)
- `CARDIAC_DRIFT_HIGH` — drift ≥12 bpm at km 15 vs km 5 (aerobic base needs work)
- `CARDIAC_DRIFT_IMPROVING` — consistent trend toward lower drift

**User-facing value**: "Your heart rate rises less during long runs than it did 8 weeks ago — your aerobic efficiency is improving."

---

### LT HR — Lactate Threshold Heart Rate estimate

**What it measures**: The HR at which the body transitions from aerobic to primarily anaerobic metabolism. A rising LT HR means the runner can sustain harder effort at the same metabolic cost.

**Source data**: Workout HR distributions. Estimated from the HR at which pace starts degrading relative to effort, or from tempo run HR data.

**Computation**: Weekly estimate from tempo/threshold workouts (25–40 min sustained effort). Compare trend over 4–8 weeks.

**Signal codes emitted:**
- `LT_HR_IMPROVING` — estimated LT HR rising ≥2 bpm over 4 weeks
- `LT_HR_STALLED` — plateau despite continued training

**User-facing value**: "Your lactate threshold has likely shifted upward — you can now run faster before effort starts compounding."

---

### Monthly training block analysis

**Purpose**: Attribute fitness changes to training phases. Surface the correlation between training type and metric improvement.

**Input**: User-defined phase labels (or auto-detected from 7-day training load shape: low = base, rising = build, high = peak, drop = taper). VO2max, Pa:Hr, HRR, cardiac drift per phase.

**Output**: Per-phase delta for each metric. "Which block improved you most." Overtraining entry point detection: when did 2+ metrics diverge simultaneously?

**Caution codes:**
- `OVERTRAINING_RISK` — ≥3 of {RHR_ELEVATED, HRV_DECREASED, HRR_DECREASED, PA_HR_DEGRADING} active simultaneously for ≥4 days
- `RECOVERY_BLOCK_EFFECTIVE` — baselines restored within 7 days of a taper/recovery phase
- `INTENSITY_DOSE_OPTIMAL` — VO2max improved in a build phase without triggering OVERTRAINING_RISK

---

### P1 signal table

| Signal | HealthKit Source | Computation | Codes emitted |
|---|---|---|---|
| Pa:Hr | Workout + HR samples | Weekly avg pace/HR at aerobic zone | `PA_HR_IMPROVING`, `PA_HR_STALLED`, `PA_HR_DEGRADING` |
| HRR | Post-workout HR | 60s HR drop after workout end | `HRR_IMPROVING`, `HRR_STALLED`, `HRR_DECREASED` |
| VO2max trend | `HKQuantityTypeIdentifierVO2Max` | Weekly reading, block attribution | `VO2MAX_IMPROVING`, `VO2MAX_PLATEAU`, `TRAINING_BLOCK_EFFECTIVE` |
| Cardiac drift | Long run per-km HR | HR delta km5→km15 trend | `CARDIAC_DRIFT_REDUCED`, `CARDIAC_DRIFT_HIGH` |
| LT HR estimate | Tempo workout HR | HR at sustained threshold effort | `LT_HR_IMPROVING`, `LT_HR_STALLED` |
| Multi-signal overtraining | Combined | ≥3 codes active ≥4 days | `OVERTRAINING_RISK` |

---

## Open questions

- [ ] Garmin / Strava adapter design (deferred to post-first-open)
- [ ] Cross-device sync: when a user has both Apple Watch and Whoop, which wins?
- [ ] Training-load proxy formula — TRIMP, Banister, or simple sum-of-(duration × intensity)?
- [ ] Sleep stage weighting — should deep sleep deficit weight differently than total deficit?
- [ ] Cycle-tracking integration for menstruating users (separate baseline windowing)?
- [ ] Pa:Hr computation: should aerobic zone be fixed (130–155) or user-baseline-relative?
- [ ] Cardiac drift: minimum distance threshold for long-run classification?
- [ ] LT HR estimation accuracy without lab testing — use Apple Watch HR zones or user-set zones?
- [ ] Training block auto-detection algorithm vs user-defined labels — which is primary?
