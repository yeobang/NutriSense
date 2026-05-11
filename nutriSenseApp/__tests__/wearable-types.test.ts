/**
 * Contract tests for the wearable model + provider interface.
 *
 * The model is mostly types — these tests lock the runtime helpers
 * (preflightCapabilityWarnings, emptyDailyRollup, providerLabel) and
 * confirm a hand-built rollup matches the DailyRollup shape so downstream
 * code can rely on it without runtime surprises.
 */
import {
  emptyDailyRollup,
  preflightCapabilityWarnings,
  providerLabel,
  type DailyRollup,
  type ProviderCapabilities,
  type WearableProvider,
  type WearableProviderId,
} from '../lib/wearable';

describe('preflightCapabilityWarnings', () => {
  function fullCapabilities(): ProviderCapabilities {
    return {
      sleep_total_hours: true,
      sleep_stages: true,
      resting_heart_rate: true,
      heart_rate_avg: true,
      heart_rate_per_minute: true,
      hrv_sdnn: true,
      respiration_rate: true,
      workouts: true,
      active_energy: true,
      step_count: true,
      body_composition: true,
    };
  }

  it('returns no warnings when every recommended signal is supported', () => {
    expect(preflightCapabilityWarnings(fullCapabilities())).toEqual([]);
  });

  it('flags HRV when the provider does not expose it (Garmin via HealthKit case)', () => {
    const caps = { ...fullCapabilities(), hrv_sdnn: false };
    const warnings = preflightCapabilityWarnings(caps);
    expect(warnings).toEqual([
      { code: 'HRV_UNAVAILABLE_FROM_PROVIDER', field: 'hrv_sdnn_ms' },
    ]);
  });

  it('flags sleep stages when the provider only delivers total hours (aggregated JSON case)', () => {
    const caps = { ...fullCapabilities(), sleep_stages: false };
    expect(preflightCapabilityWarnings(caps)).toEqual([
      { code: 'SLEEP_STAGES_UNAVAILABLE_FROM_PROVIDER', field: 'sleep_stages' },
    ]);
  });

  it('flags every missing recommended signal at once', () => {
    const caps = {
      ...fullCapabilities(),
      hrv_sdnn: false,
      sleep_stages: false,
      respiration_rate: false,
    };
    const codes = preflightCapabilityWarnings(caps).map((w) => w.code);
    expect(codes).toEqual([
      'HRV_UNAVAILABLE_FROM_PROVIDER',
      'SLEEP_STAGES_UNAVAILABLE_FROM_PROVIDER',
      'RESPIRATION_UNAVAILABLE_FROM_PROVIDER',
    ]);
  });

  it('does NOT warn for required-but-supported signals', () => {
    // Required: sleep_total_hours, resting_heart_rate. Recommended only.
    const caps = { ...fullCapabilities(), heart_rate_per_minute: false };
    expect(preflightCapabilityWarnings(caps)).toEqual([]);
  });
});

describe('emptyDailyRollup', () => {
  it('produces a well-formed null-everywhere rollup', () => {
    const rollup = emptyDailyRollup('2026-05-07', {
      provider: 'mock',
      device: null,
    });
    expect(rollup.metric_date).toBe('2026-05-07');
    expect(rollup.source.provider).toBe('mock');
    expect(rollup.sleep_hours).toBeNull();
    expect(rollup.resting_hr_bpm).toBeNull();
    expect(rollup.hrv_sdnn_ms).toBeNull();
    expect(rollup.workouts).toEqual({
      count: 0,
      total_minutes: 0,
      intensity_proxy: null,
    });
    expect(rollup.body).toEqual({
      body_mass_kg: null,
      body_mass_index: null,
      body_fat_pct: null,
    });
    expect(rollup.training_load_7d).toBeNull();
  });

  it('sets captured_at to a recent ISO timestamp', () => {
    const before = Date.now();
    const rollup = emptyDailyRollup('2026-05-07', { provider: 'mock' });
    const captured = Date.parse(rollup.captured_at);
    expect(captured).toBeGreaterThanOrEqual(before - 1000);
    expect(captured).toBeLessThanOrEqual(Date.now() + 1000);
  });
});

describe('providerLabel', () => {
  it.each<[WearableProviderId, string]>([
    ['apple_healthkit', 'Apple HealthKit'],
    ['apple_health_export_json', 'Apple Health (JSON export)'],
    ['apple_health_export_xml', 'Apple Health (XML export)'],
    ['garmin_api', 'Garmin Connect API'],
    ['mock', 'Mock fixture'],
  ])('returns the stable display label for %s', (id, expected) => {
    expect(providerLabel(id)).toBe(expected);
  });
});

describe('WearableProvider interface — structural compile-time check', () => {
  it('a hand-rolled mock satisfies the interface and produces a valid rollup', async () => {
    // This test exists to fail at compile time if the interface drifts.
    const fakeProvider: WearableProvider = {
      info: {
        id: 'mock',
        display_name: 'Mock',
        description: '...',
        capabilities: {
          sleep_total_hours: true,
          sleep_stages: false,
          resting_heart_rate: true,
          heart_rate_avg: true,
          heart_rate_per_minute: false,
          hrv_sdnn: false,
          respiration_rate: false,
          workouts: true,
          active_energy: true,
          step_count: true,
          body_composition: false,
        },
      },
      async isAvailable() {
        return true;
      },
      async requestPermissions() {
        return 'granted';
      },
      async fetchDailyRollups(startDate, _endDate) {
        const rollup: DailyRollup = emptyDailyRollup(startDate, {
          provider: 'mock',
        });
        return { rollups: [rollup], range_warnings: [] };
      },
    };

    const available = await fakeProvider.isAvailable();
    expect(available).toBe(true);

    const verdict = await fakeProvider.requestPermissions();
    expect(verdict).toBe('granted');

    const result = await fakeProvider.fetchDailyRollups('2026-05-07', '2026-05-07');
    expect(result.rollups).toHaveLength(1);
    expect(result.rollups[0].metric_date).toBe('2026-05-07');
    expect(result.range_warnings).toEqual([]);
  });
});
