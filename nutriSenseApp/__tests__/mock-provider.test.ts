/**
 * Tests for the mock WearableProvider.
 *
 * Locks: determinism, scenario bands, range expansion, fills training_load_7d,
 * conforms to the WearableProvider interface.
 */
import {
  createMockProvider,
  synthesizeRollup,
  type WearableProvider,
} from '../lib/wearable';

describe('synthesizeRollup', () => {
  it('is deterministic across calls for the same date + scenario', () => {
    const a = synthesizeRollup('2026-05-11', 'balanced', '2026-05-11T00:00:00Z');
    const b = synthesizeRollup('2026-05-11', 'balanced', '2026-05-11T00:00:00Z');
    expect(b).toEqual(a);
  });

  it('produces real variance across a week (not a constant fixture)', () => {
    // Bands like RHR are integer 55..62 — 2-day collisions are common by
    // chance. Across 7 days, assert each signal hits at least 3 distinct
    // values; that's well past random-noise level and catches a stuck mock.
    const week = ['01', '02', '03', '04', '05', '06', '07'].map((d) =>
      synthesizeRollup(`2026-05-${d}`, 'balanced', 'X'),
    );
    const distinct = (xs: (number | null)[]) =>
      new Set(xs.filter((v) => v != null)).size;
    expect(distinct(week.map((r) => r.sleep_hours))).toBeGreaterThanOrEqual(3);
    expect(distinct(week.map((r) => r.resting_hr_bpm))).toBeGreaterThanOrEqual(3);
    expect(distinct(week.map((r) => r.hrv_sdnn_ms))).toBeGreaterThanOrEqual(3);
  });

  it('strained scenario lowers HRV and raises RHR vs balanced', () => {
    const balanced = synthesizeRollup('2026-05-11', 'balanced', 'X');
    const strained = synthesizeRollup('2026-05-11', 'strained', 'X');
    expect(strained.hrv_sdnn_ms!).toBeLessThan(balanced.hrv_sdnn_ms!);
    expect(strained.resting_hr_bpm!).toBeGreaterThan(balanced.resting_hr_bpm!);
    expect(strained.sleep_hours!).toBeLessThan(balanced.sleep_hours!);
  });

  it('fresh scenario raises HRV + sleep, lowers RHR vs balanced', () => {
    const balanced = synthesizeRollup('2026-05-11', 'balanced', 'X');
    const fresh = synthesizeRollup('2026-05-11', 'fresh', 'X');
    expect(fresh.hrv_sdnn_ms!).toBeGreaterThan(balanced.hrv_sdnn_ms!);
    expect(fresh.sleep_hours!).toBeGreaterThan(balanced.sleep_hours!);
    expect(fresh.resting_hr_bpm!).toBeLessThan(balanced.resting_hr_bpm!);
  });

  it('always fills training_load_7d (recovery engine never sees null from mock)', () => {
    const r = synthesizeRollup('2026-05-11', 'balanced', 'X');
    expect(typeof r.training_load_7d).toBe('number');
    expect(r.training_load_7d).toBeGreaterThan(0);
    expect(r.training_load_7d).toBeLessThanOrEqual(1);
  });

  it('tags source.provider as mock', () => {
    const r = synthesizeRollup('2026-05-11', 'balanced', 'X');
    expect(r.source.provider).toBe('mock');
  });

  it('honors capturedAt override for stable test assertions', () => {
    const r = synthesizeRollup('2026-05-11', 'balanced', '2030-01-01T00:00:00Z');
    expect(r.captured_at).toBe('2030-01-01T00:00:00Z');
  });
});

describe('createMockProvider', () => {
  let provider: WearableProvider;

  beforeEach(() => {
    provider = createMockProvider({ scenario: 'balanced', capturedAt: 'C' });
  });

  it('isAvailable + requestPermissions both succeed (no native deps)', async () => {
    expect(await provider.isAvailable()).toBe(true);
    expect(await provider.requestPermissions()).toBe('granted');
  });

  it('advertises capabilities including HRV + sleep stages', () => {
    expect(provider.info.id).toBe('mock');
    expect(provider.info.capabilities.hrv_sdnn).toBe(true);
    expect(provider.info.capabilities.sleep_stages).toBe(true);
  });

  it('fetchDailyRollups expands [start, end] inclusive', async () => {
    const result = await provider.fetchDailyRollups('2026-05-01', '2026-05-07');
    expect(result.rollups).toHaveLength(7);
    expect(result.rollups[0].metric_date).toBe('2026-05-01');
    expect(result.rollups[6].metric_date).toBe('2026-05-07');
    expect(result.range_warnings).toEqual([]);
  });

  it('returns empty rollup list when start > end (defensive)', async () => {
    const result = await provider.fetchDailyRollups('2026-05-08', '2026-05-01');
    expect(result.rollups).toEqual([]);
  });

  it('single-day range returns exactly one rollup', async () => {
    const result = await provider.fetchDailyRollups('2026-05-11', '2026-05-11');
    expect(result.rollups).toHaveLength(1);
    expect(result.rollups[0].metric_date).toBe('2026-05-11');
  });

  it('handles month boundaries correctly (no off-by-one)', async () => {
    const result = await provider.fetchDailyRollups('2026-04-29', '2026-05-02');
    expect(result.rollups.map((r) => r.metric_date)).toEqual([
      '2026-04-29',
      '2026-04-30',
      '2026-05-01',
      '2026-05-02',
    ]);
  });

  it('default scenario is balanced when options omitted', async () => {
    const def = createMockProvider();
    const balanced = createMockProvider({ scenario: 'balanced' });
    const defResult = await def.fetchDailyRollups('2026-05-11', '2026-05-11');
    const balResult = await balanced.fetchDailyRollups('2026-05-11', '2026-05-11');
    // captured_at will differ (live clock vs live clock), but every other
    // signal is seeded off the date and must match.
    expect(defResult.rollups[0].sleep_hours).toBe(balResult.rollups[0].sleep_hours);
    expect(defResult.rollups[0].hrv_sdnn_ms).toBe(balResult.rollups[0].hrv_sdnn_ms);
    expect(defResult.rollups[0].resting_hr_bpm).toBe(balResult.rollups[0].resting_hr_bpm);
  });
});
