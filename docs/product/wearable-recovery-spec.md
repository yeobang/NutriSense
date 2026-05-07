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
- **Cold start**: until the user has ≥7 days of data, the analyzer returns `recovery_status = "insufficient_data"` and surfaces "not enough data yet" UI.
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

## Open questions

- [ ] Garmin / Strava adapter design (deferred to post-first-open)
- [ ] Cross-device sync: when a user has both Apple Watch and Whoop, which wins?
- [ ] Training-load proxy formula — TRIMP, Banister, or simple sum-of-(duration × intensity)?
- [ ] Sleep stage weighting — should deep sleep deficit weight differently than total deficit?
- [ ] Cycle-tracking integration for menstruating users (separate baseline windowing)?
