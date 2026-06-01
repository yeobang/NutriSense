/**
 * HealthKit access — STUBBED.
 *
 * @kingstinct/react-native-healthkit v14 uses react-native-nitro-modules
 * which crashes on iOS 26 + Expo SDK 56 during native module initialization
 * (before any JS runs). The library has been uninstalled until a compatible
 * version or alternative is available.
 *
 * All functions return null / unavailable so the app runs without health data.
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
  metric_date: string;
  sleep_hours: number | null;
  deep_sleep_hours?: number | null;
  rem_sleep_hours?: number | null;
  core_sleep_hours?: number | null;
  resting_hr_bpm: number | null;
  hr_p10_bpm?: number | null;
  hr_p50_bpm?: number | null;
  hr_p90_bpm?: number | null;
  hrv_sdnn_ms: number | null;
  respiration_rate: number | null;
  workouts_summary: { count: number; total_minutes: number; intensity_proxy: number };
  training_load_7d: number | null;
}

export type PermissionVerdict = 'granted' | 'partial' | 'denied' | 'platform_unavailable';

const UNAVAILABLE_SCOPES: ScopeResult = {
  sleep: 'unavailable',
  heart_rate: 'unavailable',
  resting_heart_rate: 'unavailable',
  hrv: 'unavailable',
  workouts: 'unavailable',
  respiration: 'unavailable',
};

export async function requestHealthKitScopes(): Promise<ScopeResult> {
  return UNAVAILABLE_SCOPES;
}

export function classifyScopeResult(r: ScopeResult): PermissionVerdict {
  const required: ScopeStatus[] = [r.sleep, r.heart_rate, r.resting_heart_rate, r.hrv, r.workouts];
  const allUnavailable = required.every((s) => s === 'unavailable');
  if (allUnavailable && Platform.OS !== 'ios') return 'platform_unavailable';
  if (required.every((s) => s === 'granted')) return 'granted';
  if (required.some((s) => s === 'granted')) return 'partial';
  return 'denied';
}

export async function readDailyRollup(date: string): Promise<DailyRollup> {
  return {
    metric_date: date,
    sleep_hours: null,
    deep_sleep_hours: null,
    rem_sleep_hours: null,
    core_sleep_hours: null,
    resting_hr_bpm: null,
    hr_p10_bpm: null,
    hr_p50_bpm: null,
    hr_p90_bpm: null,
    hrv_sdnn_ms: null,
    respiration_rate: null,
    workouts_summary: { count: 0, total_minutes: 0, intensity_proxy: 0 },
    training_load_7d: null,
  };
}
