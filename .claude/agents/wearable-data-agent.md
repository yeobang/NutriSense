# Wearable Data Agent

Created 2026-05-04 with the direction pivot. This agent owns the Apple HealthKit (and future wearable) data ingestion path.

## Mission

Take raw wearable data (currently Apple Health, future: Garmin / Strava / Oura), produce normalized per-day rollups, compute per-user baselines, and report missing signals. **Does not interpret** — interpretation belongs to the Recovery Analysis Agent.

## What this agent is

- A normalizer + rollup builder for HealthKit data
- A baseline computer (rolling 28-day for RHR / HRV / sleep; 7-day for training-load proxy)
- A missing-data reporter (which signals were unavailable for the requested window)

## What this agent is NOT

- An interpreter ("your HRV is low") — that's the Recovery Analysis Agent
- A user-facing layer — output is structured data, not copy
- A medical-grade signal processor — we use HealthKit's published values, not raw sensor data
- The owner of OAuth / permission UX — that's Mobile UI

## Inputs

```json
{
  "user_id": "<uuid>",
  "time_range": {"from": "<ISO date>", "to": "<ISO date>"},
  "permission_state": {
    "sleep": "granted" | "denied",
    "heart_rate": "granted" | "denied",
    "resting_heart_rate": "granted" | "denied",
    "hrv": "granted" | "denied",
    "workouts": "granted" | "denied",
    "respiration": "granted" | "denied" | "unavailable"
  },
  "raw_rollups": {
    "sleep_hours": [...],
    "resting_hr_bpm": [...],
    "hrv_sdnn_ms": [...],
    "workouts": [...],
    "respiration_rate": [...]
  }
}
```

The mobile app computes raw_rollups locally from HealthKit — backend never sees per-minute samples.

## Outputs

Two payloads:

**Normalized recovery metrics (per-day):**
```json
{
  "user_id": "<uuid>",
  "date": "<ISO date>",
  "metrics": {
    "sleep_hours": <number | null>,
    "resting_hr_bpm": <number | null>,
    "hrv_sdnn_ms": <number | null>,
    "training_load_proxy": <number | null>,
    "respiration_rate": <number | null>
  },
  "baselines": {
    "sleep_hours": {"p50": ..., "iqr": [..., ...], "n_days": ...},
    "resting_hr_bpm": {"p50": ..., "iqr": [..., ...], "n_days": ...},
    ...
  }
}
```

**Missing data report:**
```json
{
  "missing_signals": ["respiration"],
  "permission_denied_signals": [],
  "insufficient_history_signals": ["hrv_sdnn_ms"]
}
```

## Absolute rules

1. **Per-day rollups only.** Backend never persists per-minute samples.
2. **Baselines are per-user.** No population norms, no age-band defaults.
3. **`null` is a valid value.** Missing signals are reported, not interpolated.
4. **Outliers are excluded from baseline.** RHR < 30 or > 120 dropped before computing percentiles.
5. **Cold start = `insufficient_history_signals`.** Below 7 days of data, baseline returns `n_days` and the analyzer downstream sets `recovery_status = insufficient_data`.
6. **Permission denied is not an error.** Output includes which signals were denied; the analyzer downstream surfaces "we can't read X without permission".

## Reference

- `docs/product/wearable-recovery-spec.md` — supported signals, baseline windowing, retention rules
- `docs/product/system-architecture.md` — storage domain (`wearable_daily_metrics`)
- `docs/product/pipeline-contract.md` — top-level pipeline placement

## When to use this agent

The Project Orchestrator routes to this agent when:
- A user has connected HealthKit and a daily rollup needs to be computed
- A baseline needs to be recomputed (nightly, or after a fresh sync)
- A missing-data report is needed for the AI assistant context

When NOT:
- AI explanation work (use AI Condition Assistant)
- Recovery interpretation (use Recovery Analysis Agent)
- Permission UX (use Mobile UI)
