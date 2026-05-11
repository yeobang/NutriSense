/**
 * Tests for the wearable rollup sync helper.
 *
 * Locks the contract that:
 *   - DailyRollup → backend wire shape mapping is field-correct
 *   - null intensity_proxy on rest days is coerced to 0 (backend default)
 *   - Batches respect MAX_ROLLUPS_PER_BATCH (90)
 *   - Empty range short-circuits without POSTing
 *   - Unavailable provider throws BEFORE any POST is attempted
 *   - Aggregate counts reflect every batch
 */
import {
  MAX_ROLLUPS_PER_BATCH,
  providerIdToBackendSource,
  serializeRollup,
  serializeRollupBatch,
  syncWearableRollups,
} from '../lib/wearable/sync';
import {
  createMockProvider,
  emptyDailyRollup,
  synthesizeRollup,
  type WearableProvider,
} from '../lib/wearable';
import type { WearableRollupBackend } from '../lib/backend-api';

describe('providerIdToBackendSource', () => {
  it('maps every provider to apple_health today (DB CHECK only allows that)', () => {
    expect(providerIdToBackendSource('mock')).toBe('apple_health');
    expect(providerIdToBackendSource('apple_healthkit')).toBe('apple_health');
    expect(providerIdToBackendSource('apple_health_export_json')).toBe('apple_health');
    expect(providerIdToBackendSource('apple_health_export_xml')).toBe('apple_health');
    expect(providerIdToBackendSource('garmin_api')).toBe('apple_health');
  });
});

describe('serializeRollup', () => {
  it('flattens workouts_summary and drops fields the backend does not accept', () => {
    const rich = synthesizeRollup('2026-05-11', 'balanced', 'X');
    const wire = serializeRollup(rich);
    expect(Object.keys(wire).sort()).toEqual(
      [
        'hrv_sdnn_ms',
        'metric_date',
        'resting_hr_bpm',
        'respiration_rate',
        'sleep_hours',
        'training_load_7d',
        'workouts_summary',
      ].sort(),
    );
    expect(wire.metric_date).toBe('2026-05-11');
    expect(wire.workouts_summary.count).toBe(rich.workouts.count);
    expect(wire.workouts_summary.total_minutes).toBe(rich.workouts.total_minutes);
  });

  it('coerces null intensity_proxy on rest days to 0 (backend default)', () => {
    const restDay = emptyDailyRollup('2026-05-11', { provider: 'mock' });
    expect(restDay.workouts.intensity_proxy).toBeNull();
    const wire = serializeRollup(restDay);
    expect(wire.workouts_summary.intensity_proxy).toBe(0);
  });

  it('preserves null biometric signals (backend treats null as missing data)', () => {
    const empty = emptyDailyRollup('2026-05-11', { provider: 'mock' });
    const wire = serializeRollup(empty);
    expect(wire.sleep_hours).toBeNull();
    expect(wire.resting_hr_bpm).toBeNull();
    expect(wire.hrv_sdnn_ms).toBeNull();
    expect(wire.training_load_7d).toBeNull();
  });
});

describe('serializeRollupBatch', () => {
  it('maps each rollup in order', () => {
    const rollups = ['2026-05-09', '2026-05-10', '2026-05-11'].map((d) =>
      synthesizeRollup(d, 'balanced', 'X'),
    );
    const batch = serializeRollupBatch(rollups);
    expect(batch).toHaveLength(3);
    expect(batch.map((r) => r.metric_date)).toEqual([
      '2026-05-09',
      '2026-05-10',
      '2026-05-11',
    ]);
  });
});

describe('syncWearableRollups', () => {
  function captureCalls() {
    const calls: Array<{
      source: string;
      rollups: WearableRollupBackend[];
    }> = [];
    const postImpl = jest.fn(async (body: typeof calls[number]) => {
      calls.push({ source: body.source, rollups: body.rollups });
      return { accepted: body.rollups.length, source: body.source };
    });
    return { calls, postImpl };
  }

  it('happy path: fetches range, POSTs single batch, returns aggregate counts', async () => {
    const provider = createMockProvider({ scenario: 'balanced', capturedAt: 'X' });
    const { calls, postImpl } = captureCalls();
    const result = await syncWearableRollups(provider, null, {
      startDate: '2026-05-05',
      endDate: '2026-05-11',
      postImpl,
    });
    expect(result).toEqual({
      fetched: 7,
      accepted: 7,
      batches: 1,
      source: 'apple_health',
    });
    expect(postImpl).toHaveBeenCalledTimes(1);
    expect(calls[0].rollups.map((r) => r.metric_date)).toEqual([
      '2026-05-05',
      '2026-05-06',
      '2026-05-07',
      '2026-05-08',
      '2026-05-09',
      '2026-05-10',
      '2026-05-11',
    ]);
    expect(calls[0].source).toBe('apple_health');
  });

  it('chunks into <=90-rollup batches when range exceeds limit', async () => {
    const provider = createMockProvider({ scenario: 'balanced', capturedAt: 'X' });
    const { calls, postImpl } = captureCalls();
    // 100 days => 2 batches (90 + 10).
    const result = await syncWearableRollups(provider, null, {
      startDate: '2026-01-01',
      endDate: '2026-04-10',
      postImpl,
    });
    expect(result.fetched).toBe(100);
    expect(result.batches).toBe(2);
    expect(result.accepted).toBe(100);
    expect(calls).toHaveLength(2);
    expect(calls[0].rollups).toHaveLength(MAX_ROLLUPS_PER_BATCH);
    expect(calls[1].rollups).toHaveLength(10);
  });

  it('empty range (start > end) short-circuits without calling postImpl', async () => {
    const provider = createMockProvider();
    const { calls, postImpl } = captureCalls();
    const result = await syncWearableRollups(provider, null, {
      startDate: '2026-05-11',
      endDate: '2026-05-05',
      postImpl,
    });
    expect(result).toEqual({
      fetched: 0,
      accepted: 0,
      batches: 0,
      source: 'apple_health',
    });
    expect(postImpl).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
  });

  it('throws when provider.isAvailable() is false — never POSTs', async () => {
    const unavailable: WearableProvider = {
      ...createMockProvider(),
      isAvailable: async () => false,
    };
    const { postImpl } = captureCalls();
    await expect(
      syncWearableRollups(unavailable, null, {
        startDate: '2026-05-05',
        endDate: '2026-05-11',
        postImpl,
      }),
    ).rejects.toThrow(/not available/);
    expect(postImpl).not.toHaveBeenCalled();
  });
});
