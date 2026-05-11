/**
 * Wearable / recovery — provider-agnostic data model.
 *
 * This is the canonical contract every wearable provider (Apple HealthKit,
 * Apple Health full-export XML, Apple Health aggregated JSON, Garmin API,
 * mock fixtures, etc.) MUST normalize their raw streams into. Downstream
 * code — the recovery analyzer, the today's-read screen, the AI Condition
 * Assistant — only ever sees `DailyRollup` shapes; it never branches on
 * which provider produced them.
 *
 * Design notes
 * ------------
 * - **Per-day rollups only.** The mobile app never POSTs per-minute samples
 *   to the backend. Each rollup represents one user-local calendar day.
 * - **Nullable everywhere.** Different providers expose different signals:
 *   Garmin Connect doesn't write HRV to HealthKit, and the aggregated JSON
 *   export drops sleep stages. Missing fields are `null`, NOT zero — the
 *   recovery engine uses `null` to populate `missing_data_warnings` and
 *   degrade the read confidence accordingly.
 * - **Provenance preserved.** Every rollup carries `source` so the engine
 *   can flag cross-source mixing (e.g. RHR from Apple Watch + sleep from
 *   Garmin) and the UI can surface "synced from <device>" affordances.
 *
 * Reference: `docs/product/wearable-recovery-spec.md`
 */

/**
 * Stable identifier for each provider implementation. Add new ones at the
 * end; do not reorder or rename — analyzer telemetry pivots on this.
 */
export type WearableProviderId =
  | 'apple_healthkit' // Native HealthKit on iOS (B010 dev build)
  | 'apple_health_export_json' // Aggregated JSON dump (HealthExport-style apps)
  | 'apple_health_export_xml' // export.xml from Apple Health full backup
  | 'garmin_api' // Direct Garmin Connect API (future)
  | 'mock'; // Static fixtures for tests / demos

/**
 * What raw signals a provider CAN deliver. Used by the UI to warn the user
 * upfront ("Garmin via HealthKit doesn't expose HRV — recovery accuracy
 * will be limited") instead of silently producing low-confidence reads.
 */
export interface ProviderCapabilities {
  sleep_total_hours: boolean;
  sleep_stages: boolean; // light / deep / REM split
  resting_heart_rate: boolean;
  heart_rate_avg: boolean;
  heart_rate_per_minute: boolean; // for zone analysis (B010 future)
  hrv_sdnn: boolean;
  respiration_rate: boolean;
  workouts: boolean;
  active_energy: boolean;
  step_count: boolean;
  body_composition: boolean; // weight / BMI / body fat
}

export interface ProviderInfo {
  id: WearableProviderId;
  display_name: string;
  /** Human-readable description shown on the connection screen. Korean by default. */
  description: string;
  capabilities: ProviderCapabilities;
}

/**
 * Provenance for a single rollup. Helps the analyzer + UI tell users what
 * device the data came from and warn on cross-source mixing.
 */
export interface RollupSource {
  provider: WearableProviderId;
  /** e.g. "iPhone17,1", "Apple Watch Series 10". Optional — JSON exports omit. */
  device?: string | null;
  /** Bundle id of the original app that wrote the sample. e.g. "com.garmin.connect.mobile". */
  upstream_app_bundle?: string | null;
}

/**
 * Workouts rolled up to daily totals. Per-workout records are NOT sent to
 * the backend; they're collapsed here so we never store per-event PII.
 */
export interface WorkoutsSummary {
  count: number;
  total_minutes: number;
  /**
   * Coarse intensity proxy in [0, 1]. Computed as
   *   sum(active_energy_kcal) / max(total_minutes, 1) / NORM
   * where NORM is calibrated per workout type. Used by `training_load_7d`.
   * Nullable when no workouts on the day.
   */
  intensity_proxy: number | null;
  /** Coarse breakdown — UI affordance only, NOT a recovery input. */
  by_type?: Record<string, number>;
}

/**
 * Body composition arrives less frequently than daily (weekly weigh-ins,
 * monthly body fat). Kept separate from the recovery signals so the
 * analyzer doesn't penalize days when no scale reading exists.
 */
export interface BodyComposition {
  body_mass_kg: number | null;
  body_mass_index: number | null;
  body_fat_pct: number | null;
}

/**
 * THE canonical per-day rollup. Every provider returns this shape.
 *
 * Numeric fields use SI units exclusively — no provider-specific units
 * leak past the boundary. Conversion lives inside each provider.
 */
export interface DailyRollup {
  /** ISO YYYY-MM-DD in the user's local timezone. */
  metric_date: string;

  /** Wall-clock when this rollup was computed (provider's view). */
  captured_at: string;

  /** Where the underlying samples came from. */
  source: RollupSource;

  // ── Recovery signals ────────────────────────────────────────────────
  /** Total time asleep (not in-bed). Hours. */
  sleep_hours: number | null;
  /** asleep / inBed ratio in [0, 1]. */
  sleep_efficiency: number | null;
  /** Stage breakdown in hours. Null when provider can't split. */
  sleep_stages: {
    light_hours: number | null;
    deep_hours: number | null;
    rem_hours: number | null;
    awake_hours: number | null;
  } | null;
  /** Number of distinct awakenings during the sleep window. */
  awakenings_count: number | null;

  /** Resting heart rate (bpm). Median of provider's daily measurements. */
  resting_hr_bpm: number | null;
  /** Daily-average heart rate (bpm). Optional — used as a fallback signal. */
  avg_hr_bpm: number | null;

  /** Heart rate variability (SDNN, ms). Critical recovery signal. */
  hrv_sdnn_ms: number | null;
  /** Breaths per minute. Optional. */
  respiration_rate: number | null;

  // ── Activity signals ────────────────────────────────────────────────
  /** Whole-day workouts rolled up. Always present (count=0 if none). */
  workouts: WorkoutsSummary;
  /** Active energy expended (kcal). Excludes basal. */
  active_energy_kcal: number | null;
  /** Basal / resting energy (kcal). */
  basal_energy_kcal: number | null;
  /** Total step count (24h). */
  step_count: number | null;
  /** Walking + running distance (km). */
  distance_km: number | null;
  /** Flights climbed. */
  flights_climbed: number | null;

  // ── Training load (rolling) ─────────────────────────────────────────
  /**
   * 7-day moving training load (acute). Computed by the recovery service,
   * NOT the provider — providers leave this null. The analyzer fills it
   * after enough history accumulates.
   */
  training_load_7d: number | null;

  // ── Body composition (sparse) ───────────────────────────────────────
  body: BodyComposition;
}

/**
 * Reasons a particular signal couldn't be computed for a given day. The
 * analyzer surfaces these in `recovery_summary.missing_data_warnings` so
 * the user understands why the read is low-confidence.
 *
 * Codes are stable identifiers; UI maps them to Korean copy at render
 * time. Add new codes at the end; never rename.
 */
export type MissingDataCode =
  | 'HRV_UNAVAILABLE_FROM_PROVIDER'
  | 'SLEEP_STAGES_UNAVAILABLE_FROM_PROVIDER'
  | 'RESPIRATION_UNAVAILABLE_FROM_PROVIDER'
  | 'NO_RESTING_HR_TODAY'
  | 'NO_SLEEP_RECORD_LAST_NIGHT'
  | 'INSUFFICIENT_BASELINE_HISTORY' // <7 days of data
  | 'CROSS_SOURCE_MIXING_DETECTED' // multi-device per day
  | 'TIMEZONE_MISMATCH'; // sample TZ != user-local TZ

export interface MissingDataWarning {
  code: MissingDataCode;
  /** Specific field name that's missing, if applicable. */
  field?: string;
  /** Free-form context for telemetry — never user-facing. */
  detail?: string;
}
