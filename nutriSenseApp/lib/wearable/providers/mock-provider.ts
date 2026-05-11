/**
 * Mock wearable provider — deterministic synthetic rollups.
 *
 * Used to drive the full wearable → analyzer → today's-read pipeline before
 * the native HealthKit dev build (B010) is available. Also used by Jest e2e
 * tests so they can assert against stable values.
 *
 * Determinism: a single integer seed derived from the metric_date drives
 * every signal. Same date in, same rollup out — across processes, machines,
 * and CI runs. No `Math.random()`, no `Date.now()` inside the rollup body.
 *
 * Scenarios:
 *   - 'balanced' (default): healthy baseline; analyzer should return
 *      `balanced` recovery status for a 28-day window.
 *   - 'strained': low HRV, elevated RHR, sleep deficit; analyzer should
 *      flag at least one caution signal.
 *   - 'fresh': above-baseline HRV + good sleep; analyzer should return
 *      `fresh` recovery status.
 *
 * The provider also fills `training_load_7d` locally — for real providers
 * this needs 7+ days of workout history; here it's a deterministic function
 * of the date so the analyzer gets a non-null acute-load signal.
 */
import {
  emptyDailyRollup,
  type DailyRollup,
  type FetchRollupsResult,
  type ProviderPermissionVerdict,
  type WearableProvider,
} from '../index';

export type MockScenario = 'balanced' | 'strained' | 'fresh';

export interface MockProviderOptions {
  scenario?: MockScenario;
  /**
   * Override the captured_at clock for tests. When provided, every rollup
   * uses this exact ISO string instead of `new Date().toISOString()`.
   */
  capturedAt?: string;
}

/**
 * Deterministic [0, 1) from (date, salt) with strong avalanche so consecutive
 * day-strings spread across the output range. Parses YYYY-MM-DD into a stable
 * day-number, mixes with the salt, then runs the xmur3 / murmur3 finalizer
 * for full bit diffusion — needed because narrow integer bands (e.g. RHR in
 * 55..62) otherwise collide on adjacent days when low bits don't propagate.
 */
function rand01(date: string, salt: number): number {
  const dayNum =
    Date.UTC(
      Number(date.slice(0, 4)),
      Number(date.slice(5, 7)) - 1,
      Number(date.slice(8, 10)),
    ) / 86_400_000;
  let h = (Math.imul(dayNum, 0x9e3779b9) + Math.imul(salt + 1, 0x85ebca6b)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h / 0x100000000;
}

interface SignalBand {
  sleep_hours: [number, number];
  resting_hr_bpm: [number, number];
  hrv_sdnn_ms: [number, number];
  respiration_rate: [number, number];
  workout_minutes: [number, number];
  intensity_proxy: [number, number];
  training_load_7d: [number, number];
}

const BANDS: Record<MockScenario, SignalBand> = {
  balanced: {
    sleep_hours: [7.0, 8.0],
    resting_hr_bpm: [55, 62],
    hrv_sdnn_ms: [45, 60],
    respiration_rate: [13.5, 15.5],
    workout_minutes: [30, 55],
    intensity_proxy: [0.4, 0.6],
    training_load_7d: [0.45, 0.6],
  },
  strained: {
    // Low HRV vs baseline, elevated RHR, sleep deficit, training load spike.
    sleep_hours: [5.2, 6.2],
    resting_hr_bpm: [64, 71],
    hrv_sdnn_ms: [28, 38],
    respiration_rate: [15.0, 17.0],
    workout_minutes: [60, 95],
    intensity_proxy: [0.7, 0.85],
    training_load_7d: [0.7, 0.85],
  },
  fresh: {
    // Above-baseline HRV, low RHR, good sleep, easy load.
    sleep_hours: [7.8, 8.8],
    resting_hr_bpm: [50, 56],
    hrv_sdnn_ms: [62, 78],
    respiration_rate: [12.5, 14.5],
    workout_minutes: [20, 40],
    intensity_proxy: [0.25, 0.4],
    training_load_7d: [0.3, 0.45],
  },
};

function pick(
  date: string,
  salt: number,
  band: [number, number],
  decimals = 1,
): number {
  const [lo, hi] = band;
  const raw = lo + rand01(date, salt) * (hi - lo);
  const factor = 10 ** decimals;
  return Math.round(raw * factor) / factor;
}

/**
 * Synthesize one DailyRollup for the given local-calendar date.
 *
 * Exported separately so tests + the e2e helper can build single rollups
 * without instantiating the full provider.
 */
export function synthesizeRollup(
  date: string,
  scenario: MockScenario = 'balanced',
  capturedAt?: string,
): DailyRollup {
  const band = BANDS[scenario];
  const workoutMinutes = pick(date, 5, band.workout_minutes, 0);
  const intensity = pick(date, 6, band.intensity_proxy, 2);
  // ~1 in 3 days is a rest day in the balanced/fresh bands.
  const restDay = scenario !== 'strained' && rand01(date, 7) < 0.33;

  const base = emptyDailyRollup(date, {
    provider: 'mock',
    device: 'mock-device',
  });
  return {
    ...base,
    captured_at: capturedAt ?? base.captured_at,
    sleep_hours: pick(date, 1, band.sleep_hours, 2),
    sleep_efficiency: Math.round(pick(date, 2, [0.85, 0.95], 4) * 100) / 100,
    sleep_stages: {
      light_hours: pick(date, 10, [3.0, 4.5], 2),
      deep_hours: pick(date, 11, [0.8, 1.4], 2),
      rem_hours: pick(date, 12, [1.0, 1.8], 2),
      awake_hours: pick(date, 13, [0.1, 0.4], 2),
    },
    awakenings_count: Math.floor(pick(date, 14, [0, 4], 0)),
    resting_hr_bpm: pick(date, 3, band.resting_hr_bpm, 0),
    avg_hr_bpm: pick(date, 15, [68, 82], 0),
    hrv_sdnn_ms: pick(date, 4, band.hrv_sdnn_ms, 0),
    respiration_rate: pick(date, 16, band.respiration_rate, 1),
    workouts: restDay
      ? { count: 0, total_minutes: 0, intensity_proxy: null }
      : {
          count: workoutMinutes > 60 ? 2 : 1,
          total_minutes: workoutMinutes,
          intensity_proxy: intensity,
        },
    active_energy_kcal: restDay
      ? pick(date, 17, [200, 400], 0)
      : pick(date, 17, [400, 900], 0),
    basal_energy_kcal: pick(date, 18, [1500, 1700], 0),
    step_count: Math.floor(pick(date, 19, [5000, 14000], 0)),
    distance_km: pick(date, 20, [3, 12], 1),
    flights_climbed: Math.floor(pick(date, 21, [4, 18], 0)),
    training_load_7d: pick(date, 22, band.training_load_7d, 2),
    body: {
      body_mass_kg: 70.0,
      body_mass_index: 22.5,
      body_fat_pct: 18.0,
    },
  };
}

/**
 * Iterate every local-calendar day in [start, end] inclusive.
 * Both dates are ISO YYYY-MM-DD strings.
 */
function* iterDays(start: string, end: string): Generator<string> {
  const s = new Date(`${start}T00:00:00Z`);
  const e = new Date(`${end}T00:00:00Z`);
  if (s > e) return;
  for (let d = new Date(s); d <= e; d.setUTCDate(d.getUTCDate() + 1)) {
    yield d.toISOString().slice(0, 10);
  }
}

export function createMockProvider(
  options: MockProviderOptions = {},
): WearableProvider {
  const scenario = options.scenario ?? 'balanced';
  return {
    info: {
      id: 'mock',
      display_name: 'Mock (synthetic)',
      description: '합성 데이터 제공자 — 실 기기 없이 분석기 경로 검증용.',
      capabilities: {
        sleep_total_hours: true,
        sleep_stages: true,
        resting_heart_rate: true,
        heart_rate_avg: true,
        heart_rate_per_minute: false,
        hrv_sdnn: true,
        respiration_rate: true,
        workouts: true,
        active_energy: true,
        step_count: true,
        body_composition: true,
      },
    },
    async isAvailable() {
      return true;
    },
    async requestPermissions(): Promise<ProviderPermissionVerdict> {
      return 'granted';
    },
    async fetchDailyRollups(
      startDate: string,
      endDate: string,
    ): Promise<FetchRollupsResult> {
      const rollups: DailyRollup[] = [];
      for (const day of iterDays(startDate, endDate)) {
        rollups.push(synthesizeRollup(day, scenario, options.capturedAt));
      }
      return { rollups, range_warnings: [] };
    },
  };
}
