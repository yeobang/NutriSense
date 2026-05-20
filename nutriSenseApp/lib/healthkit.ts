/**
 * HealthKit access — single switchable module (B010).
 *
 * Design contract (matches `docs/product/wearable-recovery-spec.md`):
 *   - Per-day rollup ONLY. The mobile app never POSTs per-minute samples.
 *   - Permission flow returns one ScopeStatus per logical scope.
 *   - Errors are caught and returned as null / unavailable — never thrown.
 *
 * Unit notes (@kingstinct/react-native-healthkit v14):
 *   - HKQuantityTypeIdentifierHeartRate default unit: count/s  → ×60 = bpm
 *   - HKQuantityTypeIdentifierRestingHeartRate default unit: count/min = bpm
 *   - HKQuantityTypeIdentifierHeartRateVariabilitySDNN default unit: ms
 *   - HKQuantityTypeIdentifierRespiratoryRate default unit: count/s → ×60 = /min
 */
import {
  CategoryValueSleepAnalysis,
  isHealthDataAvailable,
  queryCategorySamples,
  queryQuantitySamples,
  queryWorkoutSamples,
  requestAuthorization,
  WorkoutActivityType,
} from '@kingstinct/react-native-healthkit';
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

const UNAVAILABLE_SCOPES: ScopeResult = {
  sleep: 'unavailable',
  heart_rate: 'unavailable',
  resting_heart_rate: 'unavailable',
  hrv: 'unavailable',
  workouts: 'unavailable',
  respiration: 'unavailable',
};

/**
 * Request the full HealthKit scope set.
 *
 * HealthKit's privacy model: the OS cannot reveal per-permission grant status
 * (preventing apps from inferring sensitive data existence). After
 * requestAuthorization shows the sheet we proceed optimistically — data
 * absence in readDailyRollup() surfaces the actual permission state.
 */
export async function requestHealthKitScopes(): Promise<ScopeResult> {
  if (Platform.OS !== 'ios') return UNAVAILABLE_SCOPES;
  if (!isHealthDataAvailable()) return UNAVAILABLE_SCOPES;

  try {
    await requestAuthorization(READ_TYPES);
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

/**
 * Classify a ScopeResult into the verdict the screen renders.
 * Pure — fully unit-testable with no native dependency.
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

// ---------------------------------------------------------------------------
// Internal query helpers — each returns null on error so the recovery
// engine surfaces missing_data_warnings instead of crashing.
// ---------------------------------------------------------------------------

const ASLEEP_VALUES = new Set([
  CategoryValueSleepAnalysis.asleepUnspecified,
  CategoryValueSleepAnalysis.asleepCore,
  CategoryValueSleepAnalysis.asleepDeep,
  CategoryValueSleepAnalysis.asleepREM,
]);

/** noon-to-noon window captures overnight sleep reliably */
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
  try {
    const { from, to } = sleepWindow(date);
    const samples = await queryCategorySamples('HKCategoryTypeIdentifierSleepAnalysis', {
      from,
      to,
    });

    let totalMs = 0;
    let deepMs = 0;
    let remMs = 0;
    let coreMs = 0;

    for (const s of samples) {
      if (!ASLEEP_VALUES.has(s.value as CategoryValueSleepAnalysis)) continue;
      const dur = new Date(s.endDate).getTime() - new Date(s.startDate).getTime();
      totalMs += dur;
      if (s.value === CategoryValueSleepAnalysis.asleepDeep) deepMs += dur;
      else if (s.value === CategoryValueSleepAnalysis.asleepREM) remMs += dur;
      else if (s.value === CategoryValueSleepAnalysis.asleepCore) coreMs += dur;
    }

    const toH = (ms: number) => (ms > 0 ? parseFloat((ms / 3_600_000).toFixed(2)) : null);
    return {
      total: toH(totalMs),
      deep: toH(deepMs),
      rem: toH(remMs),
      core: toH(coreMs),
    };
  } catch {
    return { total: null, deep: null, rem: null, core: null };
  }
}

async function queryRestingHR(dayStart: Date, dayEnd: Date): Promise<number | null> {
  try {
    const samples = await queryQuantitySamples('HKQuantityTypeIdentifierRestingHeartRate', {
      from: dayStart,
      to: dayEnd,
    });
    if (samples.length === 0) return null;
    // Apple Watch emits one daily resting HR — take the last (most recent)
    return Math.round(samples[samples.length - 1].quantity);
  } catch {
    return null;
  }
}

async function queryHRV(dayStart: Date, dayEnd: Date): Promise<number | null> {
  try {
    // HRV is measured overnight; widen to noon-to-noon to capture early morning samples
    const samples = await queryQuantitySamples('HKQuantityTypeIdentifierHeartRateVariabilitySDNN', {
      from: dayStart,
      to: dayEnd,
    });
    if (samples.length === 0) return null;
    const avg = samples.reduce((s, x) => s + x.quantity, 0) / samples.length;
    return parseFloat(avg.toFixed(1));
  } catch {
    return null;
  }
}

async function queryRespirationRate(dayStart: Date, dayEnd: Date): Promise<number | null> {
  try {
    const samples = await queryQuantitySamples('HKQuantityTypeIdentifierRespiratoryRate', {
      from: dayStart,
      to: dayEnd,
    });
    if (samples.length === 0) return null;
    const avg = samples.reduce((s, x) => s + x.quantity, 0) / samples.length;
    // Default unit is count/s → ×60 = breaths/min
    return parseFloat((avg * 60).toFixed(1));
  } catch {
    return null;
  }
}

async function queryHRPercentiles(
  dayStart: Date,
  dayEnd: Date,
): Promise<{ p10: number | null; p50: number | null; p90: number | null }> {
  try {
    const samples = await queryQuantitySamples('HKQuantityTypeIdentifierHeartRate', {
      from: dayStart,
      to: dayEnd,
    });
    if (samples.length === 0) return { p10: null, p50: null, p90: null };
    // Default unit is count/s → ×60 = bpm
    const values = samples.map((s) => s.quantity * 60).sort((a, b) => a - b);
    const pct = (p: number) => Math.round(values[Math.floor((values.length - 1) * p)]);
    return { p10: pct(0.1), p50: pct(0.5), p90: pct(0.9) };
  } catch {
    return { p10: null, p50: null, p90: null };
  }
}

function workoutIntensity(type: WorkoutActivityType): number {
  switch (type) {
    case WorkoutActivityType.running:
    case WorkoutActivityType.cycling:
    case WorkoutActivityType.swimming:
      return 0.85;
    case WorkoutActivityType.functionalStrengthTraining:
    case WorkoutActivityType.traditionalStrengthTraining:
    case WorkoutActivityType.crossTraining:
      return 0.65;
    case WorkoutActivityType.walking:
    case WorkoutActivityType.yoga:
      return 0.3;
    default:
      return 0.5;
  }
}

interface WorkoutDay {
  count: number;
  total_minutes: number;
  intensity_proxy: number;
}

async function queryWorkoutsForDay(dayStart: Date, dayEnd: Date): Promise<WorkoutDay> {
  try {
    const workouts = await queryWorkoutSamples({ from: dayStart, to: dayEnd });
    if (workouts.length === 0) return { count: 0, total_minutes: 0, intensity_proxy: 0 };
    let maxIntensity = 0;
    let totalMin = 0;
    for (const w of workouts) {
      const min = (new Date(w.endDate).getTime() - new Date(w.startDate).getTime()) / 60_000;
      totalMin += min;
      const intens = workoutIntensity(w.workoutActivityType as WorkoutActivityType);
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
  try {
    const end = new Date(`${date}T23:59:59`);
    const start = new Date(end);
    start.setDate(start.getDate() - 7);
    const workouts = await queryWorkoutSamples({ from: start, to: end });
    if (workouts.length === 0) return null;
    const total = workouts.reduce((sum, w) => {
      const min = (new Date(w.endDate).getTime() - new Date(w.startDate).getTime()) / 60_000;
      return sum + min * workoutIntensity(w.workoutActivityType as WorkoutActivityType);
    }, 0);
    return parseFloat((total / 7).toFixed(1));
  } catch {
    return null;
  }
}

/**
 * Compute a per-day rollup for the given user-local date (YYYY-MM-DD).
 *
 * Reads HealthKit samples for the named signals, aggregates to one value per
 * signal per day, and returns the DailyRollup the backend expects. All
 * per-field errors return null — the recovery analyzer surfaces them as
 * missing_data_warnings rather than crashing.
 */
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
