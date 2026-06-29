/**
 * HealthKit access — lazy-loaded to survive iOS 26 + Expo SDK 56 init crash.
 *
 * @kingstinct/react-native-healthkit v14 uses react-native-nitro-modules which
 * calls NitroModules.createHybridObject() synchronously at module evaluation
 * time. On iOS 26 this can throw a fatal JS exception before any UI renders.
 * Wrapping require() in try-catch keeps the crash contained — HealthKit returns
 * null / unavailable instead of crashing the app.
 *
 * v14 API note: query options changed from { from, to } to
 *   { filter: { date: { startDate, endDate } }, limit: 0 }
 *
 * Unit notes (@kingstinct/react-native-healthkit v14):
 * Unit reality (verified on-device 2026-06-29): kingstinct v14 returns
 * `sample.quantity` already in the canonical per-minute / standard unit, NOT
 * count/s. A live heart-rate sample read back as ~61 (bpm), and resting HR as
 * ~63 (bpm) — so NO ×60 conversion is applied to any rate signal.
 *   - HKQuantityTypeIdentifierHeartRate → bpm (already per-minute)
 *   - HKQuantityTypeIdentifierRestingHeartRate → bpm
 *   - HKQuantityTypeIdentifierHeartRateVariabilitySDNN → ms
 *   - HKQuantityTypeIdentifierRespiratoryRate → breaths/min (already per-minute)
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

// Stable HealthKit enum values — avoids importing enums at module eval time.
// CategoryValueSleepAnalysis: asleepUnspecified=1, asleepCore=3, asleepDeep=4, asleepREM=5
const HK_ASLEEP_VALUES = new Set([1, 3, 4, 5]);
// WorkoutActivityType intensity buckets (numeric HK constants)
const HK_HIGH_INTENSITY = new Set([37, 13, 46]); // running, cycling, swimming
const HK_MED_INTENSITY = new Set([20, 50, 11]); // functionalStrength, traditionalStrength, crossTraining
const HK_LOW_INTENSITY = new Set([52, 57]); // walking, yoga

type HKModule = typeof import('@kingstinct/react-native-healthkit');
let _hk: HKModule | null | undefined = undefined;

// eslint-disable-next-line @typescript-eslint/no-require-imports
function requireHK(): HKModule | null {
  if (_hk === undefined) {
    try {
      _hk = require('@kingstinct/react-native-healthkit') as HKModule;
    } catch {
      _hk = null;
    }
  }
  return _hk;
}

const READ_TYPES = {
  toRead: [
    'HKQuantityTypeIdentifierHeartRate',
    'HKQuantityTypeIdentifierRestingHeartRate',
    'HKQuantityTypeIdentifierHeartRateVariabilitySDNN',
    'HKQuantityTypeIdentifierRespiratoryRate',
    'HKCategoryTypeIdentifierSleepAnalysis',
    'HKWorkoutTypeIdentifier',
  ],
} as const;

export async function requestHealthKitScopes(): Promise<ScopeResult> {
  if (Platform.OS !== 'ios') return UNAVAILABLE_SCOPES;
  const hk = requireHK();
  if (!hk) return UNAVAILABLE_SCOPES;
  if (!hk.isHealthDataAvailable()) return UNAVAILABLE_SCOPES;
  try {
    await hk.requestAuthorization(READ_TYPES);
    return {
      sleep: 'granted',
      heart_rate: 'granted',
      resting_heart_rate: 'granted',
      hrv: 'granted',
      workouts: 'granted',
      respiration: 'granted',
    };
  } catch {
    return {
      sleep: 'denied',
      heart_rate: 'denied',
      resting_heart_rate: 'denied',
      hrv: 'denied',
      workouts: 'denied',
      respiration: 'denied',
    };
  }
}

export function classifyScopeResult(r: ScopeResult): PermissionVerdict {
  const required: ScopeStatus[] = [r.sleep, r.heart_rate, r.resting_heart_rate, r.hrv, r.workouts];
  const allUnavailable = required.every((s) => s === 'unavailable');
  if (allUnavailable && Platform.OS !== 'ios') return 'platform_unavailable';
  if (required.every((s) => s === 'granted')) return 'granted';
  if (required.some((s) => s === 'granted')) return 'partial';
  return 'denied';
}

// ---------------------------------------------------------------------------
// Internal query helpers — each returns null on error so the recovery
// engine surfaces missing_data_warnings instead of crashing.
// ---------------------------------------------------------------------------

function dateFilter(from: Date, to: Date) {
  return { filter: { date: { startDate: from, endDate: to } }, limit: 0 } as const;
}

function sleepWindow(date: string): { from: Date; to: Date } {
  const prev = new Date(`${date}T12:00:00`);
  prev.setDate(prev.getDate() - 1);
  return { from: prev, to: new Date(`${date}T12:00:00`) };
}

interface SleepResult {
  total: number | null;
  deep: number | null;
  rem: number | null;
  core: number | null;
}

async function querySleepHours(date: string): Promise<SleepResult> {
  const hk = requireHK();
  if (!hk) return { total: null, deep: null, rem: null, core: null };
  try {
    const { from, to } = sleepWindow(date);
    const samples = await hk.queryCategorySamples(
      'HKCategoryTypeIdentifierSleepAnalysis',
      dateFilter(from, to),
    );
    let totalMs = 0;
    let deepMs = 0;
    let remMs = 0;
    let coreMs = 0;
    for (const s of samples) {
      if (!HK_ASLEEP_VALUES.has(s.value as number)) continue;
      const dur = new Date(s.endDate).getTime() - new Date(s.startDate).getTime();
      totalMs += dur;
      if (s.value === 4) deepMs += dur; // asleepDeep
      else if (s.value === 5) remMs += dur; // asleepREM
      else if (s.value === 3) coreMs += dur; // asleepCore
    }
    const toH = (ms: number) => (ms > 0 ? parseFloat((ms / 3_600_000).toFixed(2)) : null);
    return { total: toH(totalMs), deep: toH(deepMs), rem: toH(remMs), core: toH(coreMs) };
  } catch {
    return { total: null, deep: null, rem: null, core: null };
  }
}

async function queryRestingHR(dayStart: Date, dayEnd: Date): Promise<number | null> {
  const hk = requireHK();
  if (!hk) return null;
  try {
    const samples = await hk.queryQuantitySamples(
      'HKQuantityTypeIdentifierRestingHeartRate',
      dateFilter(dayStart, dayEnd),
    );
    if (samples.length === 0) return null;
    return Math.round(samples[samples.length - 1].quantity);
  } catch {
    return null;
  }
}

async function queryHRV(dayStart: Date, dayEnd: Date): Promise<number | null> {
  const hk = requireHK();
  if (!hk) return null;
  try {
    const samples = await hk.queryQuantitySamples(
      'HKQuantityTypeIdentifierHeartRateVariabilitySDNN',
      dateFilter(dayStart, dayEnd),
    );
    if (samples.length === 0) return null;
    const avg = samples.reduce((s, x) => s + x.quantity, 0) / samples.length;
    return parseFloat(avg.toFixed(1));
  } catch {
    return null;
  }
}

async function queryRespirationRate(dayStart: Date, dayEnd: Date): Promise<number | null> {
  const hk = requireHK();
  if (!hk) return null;
  try {
    const samples = await hk.queryQuantitySamples(
      'HKQuantityTypeIdentifierRespiratoryRate',
      dateFilter(dayStart, dayEnd),
    );
    if (samples.length === 0) return null;
    const avg = samples.reduce((s, x) => s + x.quantity, 0) / samples.length;
    return parseFloat(avg.toFixed(1));
  } catch {
    return null;
  }
}

async function queryHRPercentiles(
  dayStart: Date,
  dayEnd: Date,
): Promise<{ p10: number | null; p50: number | null; p90: number | null }> {
  const hk = requireHK();
  if (!hk) return { p10: null, p50: null, p90: null };
  try {
    const samples = await hk.queryQuantitySamples(
      'HKQuantityTypeIdentifierHeartRate',
      dateFilter(dayStart, dayEnd),
    );
    if (samples.length === 0) return { p10: null, p50: null, p90: null };
    const values = samples.map((s) => s.quantity).sort((a, b) => a - b);
    const pct = (p: number) => Math.round(values[Math.floor((values.length - 1) * p)]);
    return { p10: pct(0.1), p50: pct(0.5), p90: pct(0.9) };
  } catch {
    return { p10: null, p50: null, p90: null };
  }
}

function workoutIntensity(type: number): number {
  if (HK_HIGH_INTENSITY.has(type)) return 0.85;
  if (HK_MED_INTENSITY.has(type)) return 0.65;
  if (HK_LOW_INTENSITY.has(type)) return 0.3;
  return 0.5;
}

interface WorkoutDay {
  count: number;
  total_minutes: number;
  intensity_proxy: number;
}

async function queryWorkoutsForDay(dayStart: Date, dayEnd: Date): Promise<WorkoutDay> {
  const hk = requireHK();
  if (!hk) return { count: 0, total_minutes: 0, intensity_proxy: 0 };
  try {
    const workouts = await hk.queryWorkoutSamples({
      filter: { date: { startDate: dayStart, endDate: dayEnd } },
      limit: 0,
    });
    if (workouts.length === 0) return { count: 0, total_minutes: 0, intensity_proxy: 0 };
    let maxIntensity = 0;
    let totalMin = 0;
    for (const w of workouts) {
      const min = (new Date(w.endDate).getTime() - new Date(w.startDate).getTime()) / 60_000;
      totalMin += min;
      const intens = workoutIntensity(w.workoutActivityType as number);
      if (intens > maxIntensity) maxIntensity = intens;
    }
    return {
      count: workouts.length,
      total_minutes: Math.round(totalMin),
      intensity_proxy: maxIntensity,
    };
  } catch {
    return { count: 0, total_minutes: 0, intensity_proxy: 0 };
  }
}

async function queryTrainingLoad7d(date: string): Promise<number | null> {
  const hk = requireHK();
  if (!hk) return null;
  try {
    const end = new Date(`${date}T23:59:59`);
    const start = new Date(end);
    start.setDate(start.getDate() - 7);
    const workouts = await hk.queryWorkoutSamples({
      filter: { date: { startDate: start, endDate: end } },
      limit: 0,
    });
    if (workouts.length === 0) return null;
    const total = workouts.reduce((sum, w) => {
      const min = (new Date(w.endDate).getTime() - new Date(w.startDate).getTime()) / 60_000;
      return sum + min * workoutIntensity(w.workoutActivityType as number);
    }, 0);
    return parseFloat((total / 7).toFixed(1));
  } catch {
    return null;
  }
}

/**
 * Definitive HealthKit diagnostic — probes the last 7 days and reports sample
 * COUNTS plus the actual error message per signal (errors are NOT swallowed
 * here, unlike the production query helpers). This is meant to answer, from a
 * single on-device screenshot, which failure mode we're in:
 *   - module not loaded → native module missing from build / init failed
 *   - StepCount also 0 (no Apple Watch needed for steps) → read permission not
 *     granted, OR authorization never actually requested
 *   - StepCount > 0 but HRV/RHR/sleep = 0 → watch data not synced to iPhone,
 *     or those specific read toggles are off
 *   - "ERROR ..." on a probe → a real runtime/API error (message shown)
 */
export async function debugHealthKitToday(): Promise<string> {
  const hk = requireHK();
  if (!hk) {
    return 'HealthKit 모듈 로드 실패 (requireHK = null)\n→ 네이티브 모듈이 빌드에 없거나 init에서 throw';
  }
  const lines: string[] = ['모듈 로드: OK'];

  try {
    lines.push(`건강데이터 사용가능: ${hk.isHealthDataAvailable()}`);
  } catch (e: any) {
    lines.push(`isHealthDataAvailable ERROR: ${e?.message ?? e}`);
  }

  // 0=unknown, 1=shouldRequest(권한 안 받음), 2=unnecessary(이미 요청됨)
  try {
    const status = await hk.getRequestStatusForAuthorization(READ_TYPES);
    lines.push(`권한요청상태: ${status} (1=요청필요/미허용, 2=요청완료)`);
  } catch (e: any) {
    lines.push(`권한상태조회 ERROR: ${e?.message ?? e}`);
  }

  const end = new Date();
  const start = new Date(end.getTime() - 7 * 24 * 60 * 60 * 1000);
  const opts = { filter: { date: { startDate: start, endDate: end } }, limit: 0 } as const;

  // StepCount first: iPhone records steps without an Apple Watch, so it
  // isolates "permission/read problem" from "no watch data".
  const quantityProbes: { label: string; id: string; scale: number }[] = [
    { label: '걸음수(워치불필요)', id: 'HKQuantityTypeIdentifierStepCount', scale: 1 },
    { label: '심박', id: 'HKQuantityTypeIdentifierHeartRate', scale: 1 },
    { label: '안정시심박', id: 'HKQuantityTypeIdentifierRestingHeartRate', scale: 1 },
    { label: 'HRV', id: 'HKQuantityTypeIdentifierHeartRateVariabilitySDNN', scale: 1 },
  ];
  for (const p of quantityProbes) {
    try {
      const s = await hk.queryQuantitySamples(p.id as any, opts as any);
      const last = s.length ? ` 최근값 ${(s[s.length - 1].quantity * p.scale).toFixed(1)}` : '';
      lines.push(`${p.label}: ${s.length}개${last}`);
    } catch (e: any) {
      lines.push(`${p.label}: ERROR ${e?.message ?? e}`);
    }
  }

  try {
    const sleep = await hk.queryCategorySamples('HKCategoryTypeIdentifierSleepAnalysis' as any, opts as any);
    lines.push(`수면샘플: ${sleep.length}개`);
  } catch (e: any) {
    lines.push(`수면: ERROR ${e?.message ?? e}`);
  }

  try {
    const w = await hk.queryWorkoutSamples({ filter: { date: { startDate: start, endDate: end } }, limit: 0 } as any);
    lines.push(`운동: ${w.length}개`);
  } catch (e: any) {
    lines.push(`운동: ERROR ${e?.message ?? e}`);
  }

  lines.push('(최근 7일 기준)');
  return lines.join('\n');
}

export async function readDailyRollup(date: string): Promise<DailyRollup> {
  const dayStart = new Date(`${date}T00:00:00`);
  const dayEnd = new Date(`${date}T23:59:59`);

  const [sleep, rhrBpm, hrvMs, respRate, hrPct, workoutDay, load7d] = await Promise.all([
    querySleepHours(date),
    queryRestingHR(dayStart, dayEnd),
    queryHRV(dayStart, dayEnd),
    queryRespirationRate(dayStart, dayEnd),
    queryHRPercentiles(dayStart, dayEnd),
    queryWorkoutsForDay(dayStart, dayEnd),
    queryTrainingLoad7d(date),
  ]);

  return {
    metric_date: date,
    sleep_hours: sleep.total,
    deep_sleep_hours: sleep.deep,
    rem_sleep_hours: sleep.rem,
    core_sleep_hours: sleep.core,
    resting_hr_bpm: rhrBpm,
    hr_p10_bpm: hrPct.p10,
    hr_p50_bpm: hrPct.p50,
    hr_p90_bpm: hrPct.p90,
    hrv_sdnn_ms: hrvMs,
    respiration_rate: respRate,
    workouts_summary: workoutDay,
    training_load_7d: load7d,
  };
}
