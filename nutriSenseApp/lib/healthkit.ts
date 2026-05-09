/**
 * HealthKit access — single switchable module (B010).
 *
 * The screen layer (`app/healthkit-permission.tsx`) calls these typed
 * functions; the actual native plumbing lives here. While the dev build
 * with `@kingstinct/react-native-healthkit` isn't shipped yet, we run the
 * stub implementation that returns `unavailable` for every scope. Once the
 * dev build lands, replace the body of `requestHealthKitScopes()` and
 * `readDailyRollup()` with the real native calls — no other file changes.
 *
 * Design contract (matches `docs/product/wearable-recovery-spec.md`):
 *   - Per-day rollup ONLY. The mobile app never POSTs per-minute samples.
 *   - Permission flow returns one ScopeStatus per logical scope.
 *   - Errors are caught and surfaced as `unavailable`, never thrown across
 *     the React boundary.
 */
import { Platform } from 'react-native';

export type ScopeStatus = 'granted' | 'denied' | 'unavailable';

export interface ScopeResult {
  sleep: ScopeStatus;
  heart_rate: ScopeStatus;
  resting_heart_rate: ScopeStatus;
  hrv: ScopeStatus;
  workouts: ScopeStatus;
  respiration: ScopeStatus;
}

export interface DailyRollup {
  metric_date: string; // ISO YYYY-MM-DD (user-local day)
  sleep_hours: number | null;
  // Sleep stage split (ROI #1). null when the wearable source didn't record
  // stage data (legacy Apple Watch values / Garmin Connect "Asleep").
  deep_sleep_hours?: number | null;
  rem_sleep_hours?: number | null;
  core_sleep_hours?: number | null;
  resting_hr_bpm: number | null;
  // Intra-day HR percentile distribution (ROI #2). Optional — older rollups
  // and minimal HealthKit setups may not have these.
  hr_p10_bpm?: number | null;
  hr_p50_bpm?: number | null;
  hr_p90_bpm?: number | null;
  hrv_sdnn_ms: number | null;
  respiration_rate: number | null;
  workouts_summary: { count: number; total_minutes: number; intensity_proxy: number };
  training_load_7d: number | null;
}

/**
 * Coarse-grained permission verdict the screen renders.
 */
export type PermissionVerdict = 'granted' | 'partial' | 'denied' | 'platform_unavailable';

/**
 * Request the full HealthKit scope set.
 *
 * STUB — replace once the dev build is live. The signature is final;
 * downstream callers don't need to change.
 *
 * Real implementation (post-dev-build):
 *   import HealthKit from '@kingstinct/react-native-healthkit';
 *   const granted = await HealthKit.requestAuthorization(READ_PERMISSIONS, []);
 *   return mapAuthStatusesToScopeResult(...);
 */
export async function requestHealthKitScopes(): Promise<ScopeResult> {
  if (Platform.OS !== 'ios') {
    return {
      sleep: 'unavailable',
      heart_rate: 'unavailable',
      resting_heart_rate: 'unavailable',
      hrv: 'unavailable',
      workouts: 'unavailable',
      respiration: 'unavailable',
    };
  }
  // TODO(B010): replace with native call once expo-dev-client +
  // @kingstinct/react-native-healthkit are installed and an EAS development
  // build is generated. See docs/product/healthkit-dev-build.md.
  return {
    sleep: 'unavailable',
    heart_rate: 'unavailable',
    resting_heart_rate: 'unavailable',
    hrv: 'unavailable',
    workouts: 'unavailable',
    respiration: 'unavailable',
  };
}

/**
 * Classify a ScopeResult into the verdict the screen renders.
 *
 * Pure function — fully unit-testable. Sleep + heart-rate + RHR + HRV +
 * workouts are required for `granted`. At least one granted plus one
 * non-granted required signal => `partial`. All non-granted required =>
 * `denied`. iOS-unavailable platform => `platform_unavailable`.
 */
export function classifyScopeResult(r: ScopeResult): PermissionVerdict {
  const required: ScopeStatus[] = [
    r.sleep,
    r.heart_rate,
    r.resting_heart_rate,
    r.hrv,
    r.workouts,
  ];
  const allUnavailable = required.every((s) => s === 'unavailable');
  if (allUnavailable && Platform.OS !== 'ios') return 'platform_unavailable';
  if (required.every((s) => s === 'granted')) return 'granted';
  if (required.some((s) => s === 'granted')) return 'partial';
  return 'denied';
}

/**
 * Compute a per-day rollup for the given user-local date.
 *
 * STUB — returns nulls for every signal (which the recovery analyzer treats
 * as `missing_data_warnings`). Real implementation collects HealthKit
 * samples between the day's local-midnight boundaries, computes median /
 * total values per spec, and returns the rollup payload.
 */
export async function readDailyRollup(date: string): Promise<DailyRollup> {
  return {
    metric_date: date,
    sleep_hours: null,
    resting_hr_bpm: null,
    hrv_sdnn_ms: null,
    respiration_rate: null,
    workouts_summary: { count: 0, total_minutes: 0, intensity_proxy: 0 },
    training_load_7d: null,
  };
}
