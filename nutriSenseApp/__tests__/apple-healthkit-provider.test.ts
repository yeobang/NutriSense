/**
 * Tests for the Apple HealthKit WearableProvider wrapper.
 *
 * The native bridge (lib/healthkit.ts) is mocked so these tests run on
 * Node without an iOS device. We lock:
 *   - isAvailable returns false on non-iOS
 *   - requestPermissions threads ScopeResult through classifyScopeResult
 *   - fetchDailyRollups iterates inclusive, calls readDailyRollup per-day,
 *     and adapts the slim shape into the canonical rich DailyRollup
 *   - rest-day intensity_proxy promotes 0 → null (engine sees "no workout"
 *     vs "zero-intensity workout")
 */
import { Platform } from 'react-native';

jest.mock('react-native', () => ({
  Platform: { OS: 'ios' },
}));

const mockRequestScopes = jest.fn();
const mockReadDailyRollup = jest.fn();
jest.mock('../lib/healthkit', () => ({
  __esModule: true,
  requestHealthKitScopes: () => mockRequestScopes(),
  readDailyRollup: (date: string) => mockReadDailyRollup(date),
  // The wrapper uses classifyScopeResult — keep real logic (pure function).
  classifyScopeResult: jest.requireActual('../lib/healthkit').classifyScopeResult,
}));

import { createAppleHealthKitProvider } from '../lib/wearable';

beforeEach(() => {
  mockRequestScopes.mockReset();
  mockReadDailyRollup.mockReset();
  (Platform as { OS: string }).OS = 'ios';
});

describe('createAppleHealthKitProvider — metadata', () => {
  it('advertises apple_healthkit id + HRV / sleep stages / RHR capabilities', () => {
    const p = createAppleHealthKitProvider();
    expect(p.info.id).toBe('apple_healthkit');
    expect(p.info.capabilities.hrv_sdnn).toBe(true);
    expect(p.info.capabilities.sleep_stages).toBe(true);
    expect(p.info.capabilities.resting_heart_rate).toBe(true);
  });
});

describe('isAvailable', () => {
  it('returns true on iOS', async () => {
    (Platform as { OS: string }).OS = 'ios';
    expect(await createAppleHealthKitProvider().isAvailable()).toBe(true);
  });

  it('returns false on Android / web (HealthKit is iOS-only)', async () => {
    (Platform as { OS: string }).OS = 'android';
    expect(await createAppleHealthKitProvider().isAvailable()).toBe(false);
  });
});

describe('requestPermissions', () => {
  it('all scopes granted → granted', async () => {
    mockRequestScopes.mockResolvedValueOnce({
      sleep: 'granted',
      heart_rate: 'granted',
      resting_heart_rate: 'granted',
      hrv: 'granted',
      workouts: 'granted',
      respiration: 'granted',
    });
    expect(await createAppleHealthKitProvider().requestPermissions()).toBe('granted');
  });

  it('mixed → partial', async () => {
    mockRequestScopes.mockResolvedValueOnce({
      sleep: 'granted',
      heart_rate: 'granted',
      resting_heart_rate: 'denied',
      hrv: 'denied',
      workouts: 'granted',
      respiration: 'unavailable',
    });
    expect(await createAppleHealthKitProvider().requestPermissions()).toBe('partial');
  });

  it('all denied → denied', async () => {
    mockRequestScopes.mockResolvedValueOnce({
      sleep: 'denied',
      heart_rate: 'denied',
      resting_heart_rate: 'denied',
      hrv: 'denied',
      workouts: 'denied',
      respiration: 'denied',
    });
    expect(await createAppleHealthKitProvider().requestPermissions()).toBe('denied');
  });

  it('platform unavailable → unavailable', async () => {
    (Platform as { OS: string }).OS = 'android';
    mockRequestScopes.mockResolvedValueOnce({
      sleep: 'unavailable',
      heart_rate: 'unavailable',
      resting_heart_rate: 'unavailable',
      hrv: 'unavailable',
      workouts: 'unavailable',
      respiration: 'unavailable',
    });
    expect(await createAppleHealthKitProvider().requestPermissions()).toBe('unavailable');
  });
});

describe('fetchDailyRollups', () => {
  it('iterates [start, end] inclusive and calls the bridge per day', async () => {
    mockReadDailyRollup.mockImplementation(async (date: string) => ({
      metric_date: date,
      sleep_hours: 7.5,
      resting_hr_bpm: 60,
      hrv_sdnn_ms: 50,
      respiration_rate: 14,
      workouts_summary: { count: 1, total_minutes: 40, intensity_proxy: 0.5 },
      training_load_7d: 0.55,
    }));

    const provider = createAppleHealthKitProvider();
    const { rollups, range_warnings } = await provider.fetchDailyRollups(
      '2026-05-09',
      '2026-05-11',
    );
    expect(rollups).toHaveLength(3);
    expect(rollups.map((r) => r.metric_date)).toEqual([
      '2026-05-09',
      '2026-05-10',
      '2026-05-11',
    ]);
    expect(mockReadDailyRollup).toHaveBeenCalledTimes(3);
    expect(range_warnings).toEqual([]);
  });

  it('adapts slim shape → canonical rich shape, tagging source=apple_healthkit', async () => {
    mockReadDailyRollup.mockResolvedValueOnce({
      metric_date: '2026-05-11',
      sleep_hours: 7.5,
      resting_hr_bpm: 60,
      hrv_sdnn_ms: 50,
      respiration_rate: 14,
      workouts_summary: { count: 1, total_minutes: 40, intensity_proxy: 0.5 },
      training_load_7d: 0.55,
    });

    const { rollups } = await createAppleHealthKitProvider().fetchDailyRollups(
      '2026-05-11',
      '2026-05-11',
    );
    const r = rollups[0];
    expect(r.source.provider).toBe('apple_healthkit');
    expect(r.sleep_hours).toBe(7.5);
    expect(r.resting_hr_bpm).toBe(60);
    expect(r.hrv_sdnn_ms).toBe(50);
    expect(r.workouts).toEqual({ count: 1, total_minutes: 40, intensity_proxy: 0.5 });
    expect(r.training_load_7d).toBe(0.55);
    // Rich fields the slim shape doesn't carry stay null.
    expect(r.sleep_stages).toBeNull();
    expect(r.active_energy_kcal).toBeNull();
    expect(r.step_count).toBeNull();
  });

  it('promotes intensity_proxy=0 on a no-workout day → null (engine sees "no workout")', async () => {
    mockReadDailyRollup.mockResolvedValueOnce({
      metric_date: '2026-05-11',
      sleep_hours: null,
      resting_hr_bpm: null,
      hrv_sdnn_ms: null,
      respiration_rate: null,
      workouts_summary: { count: 0, total_minutes: 0, intensity_proxy: 0 },
      training_load_7d: null,
    });
    const { rollups } = await createAppleHealthKitProvider().fetchDailyRollups(
      '2026-05-11',
      '2026-05-11',
    );
    expect(rollups[0].workouts).toEqual({
      count: 0,
      total_minutes: 0,
      intensity_proxy: null,
    });
  });

  it('preserves null biometrics (stub path before B010 native install)', async () => {
    // This is the path that runs TODAY — the slim readDailyRollup returns
    // all nulls. The wrapper must preserve them as missing-data signals.
    mockReadDailyRollup.mockResolvedValueOnce({
      metric_date: '2026-05-11',
      sleep_hours: null,
      resting_hr_bpm: null,
      hrv_sdnn_ms: null,
      respiration_rate: null,
      workouts_summary: { count: 0, total_minutes: 0, intensity_proxy: 0 },
      training_load_7d: null,
    });
    const { rollups } = await createAppleHealthKitProvider().fetchDailyRollups(
      '2026-05-11',
      '2026-05-11',
    );
    expect(rollups[0].sleep_hours).toBeNull();
    expect(rollups[0].resting_hr_bpm).toBeNull();
    expect(rollups[0].hrv_sdnn_ms).toBeNull();
    expect(rollups[0].training_load_7d).toBeNull();
  });
});
