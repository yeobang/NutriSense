/**
 * End-to-end golden test for the wearable → recovery pipeline.
 *
 * Walks the full client contract without a real backend:
 *   1. createMockProvider({ scenario: 'strained' })  — synthetic 28d
 *   2. syncWearableRollups → POST /v1/wearable/rollups (fetch mocked)
 *   3. analyzeRecovery     → POST /v1/recovery/analyze (fetch mocked)
 *   4. getRecoveryToday    → GET  /v1/recovery/today  (fetch mocked)
 *   5. getRecoveryStatusDisplay → asserts the Korean label seen on screen
 *
 * The mocked fetch is the real one used by lib/backend-api, so request
 * URLs, methods, JSON bodies, and Authorization headers are all under test.
 * This is the golden lock that the analyzer wiring on the client side
 * matches the backend's published contract (recovery.py + schemas/recovery.py).
 */
import type { Session } from '@supabase/supabase-js';

import {
  analyzeRecovery,
  getRecoveryToday,
  postWearableRollups,
  type RecoverySummaryBody,
} from '../lib/backend-api';
import { createMockProvider } from '../lib/wearable';
import { syncWearableRollups, serializeRollupBatch } from '../lib/wearable/sync';
import { getRecoveryStatusDisplay } from '../lib/recovery-display';

// Backend base URL is set in __tests__/jest.env.ts (setupFiles) so module
// top-level reads in lib/backend-api.ts succeed before this file imports.
const BACKEND_URL = 'https://api.test.nutrisense';

const session = { access_token: 'jwt-token' } as unknown as Session;

interface CapturedRequest {
  url: string;
  method?: string;
  body?: unknown;
  authorization?: string | null;
}

function installFetchSpy(responses: Array<unknown>): {
  spy: jest.Mock;
  captured: CapturedRequest[];
} {
  const captured: CapturedRequest[] = [];
  let idx = 0;
  const spy = jest.fn(async (url: string, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    captured.push({
      url,
      method: init?.method,
      body: init?.body ? JSON.parse(init.body as string) : undefined,
      authorization: headers.Authorization ?? null,
    });
    const next = responses[idx++];
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify(next),
    } as Response;
  });
  (global as { fetch: typeof fetch }).fetch = spy as unknown as typeof fetch;
  return { spy, captured };
}

const strainedSummary: RecoverySummaryBody = {
  id: 'sum-1',
  user_id: 'u1',
  as_of: '2026-05-11',
  recovery_status: 'strained',
  uncertainty_level: 'medium',
  caution_signals: [
    { code: 'HRV_DECREASED', severity: 'caution', field: 'hrv_sdnn_ms', observed: 30, baseline: 50, delta_pct: -40 },
    { code: 'RHR_ELEVATED', severity: 'caution', field: 'resting_hr_bpm', observed: 68, baseline: 60, delta_pct: 13.3 },
  ],
  suggested_focus_areas: ['sleep', 'training_volume'],
  subjective_state_alignment: 'aligned',
  missing_data_warnings: [],
  suggested_evidence_topics: [],
  rules_version: 'recovery-1.0.0',
  created_at: '2026-05-11T08:00:00Z',
};

describe('wearable → recovery e2e golden path', () => {
  it('strained scenario: rollup POST + analyze + today fetch + UI mapping', async () => {
    const { captured } = installFetchSpy([
      { accepted: 28, source: 'apple_health' }, // rollups POST
      { recovery_summary_id: 'sum-1', summary: strainedSummary }, // analyze POST
      { summary: strainedSummary, as_of: '2026-05-11' }, // today GET
    ]);

    // 1. Provider produces 28 deterministic strained rollups.
    const provider = createMockProvider({ scenario: 'strained', capturedAt: 'X' });

    // 2. Sync them.
    const syncResult = await syncWearableRollups(provider, session, {
      startDate: '2026-04-14',
      endDate: '2026-05-11',
    });
    expect(syncResult.fetched).toBe(28);
    expect(syncResult.batches).toBe(1);
    expect(syncResult.accepted).toBe(28);

    // 3. Trigger the analyzer for today.
    const analyzeResult = await analyzeRecovery(
      { as_of: '2026-05-11' },
      session,
    );
    expect(analyzeResult.summary.recovery_status).toBe('strained');

    // 4. Fetch today's read.
    const todayResult = await getRecoveryToday(session);
    expect(todayResult.summary?.recovery_status).toBe('strained');
    expect(todayResult.as_of).toBe('2026-05-11');

    // 5. UI mapping — what the user actually sees on the home tab.
    const ui = getRecoveryStatusDisplay(todayResult.summary?.recovery_status);
    expect(ui.label).toBe('회복 우선');
    expect(ui.accent).toBe('caution');

    // ── Wire-shape assertions ───────────────────────────────────────────
    // 3 fetch calls, in order, with correct URLs + auth.
    expect(captured).toHaveLength(3);
    for (const c of captured) {
      expect(c.url.startsWith(BACKEND_URL)).toBe(true);
      expect(c.authorization).toBe('Bearer jwt-token');
    }

    // a) POST /v1/wearable/rollups
    expect(captured[0].url).toBe(`${BACKEND_URL}/v1/wearable/rollups`);
    expect(captured[0].method).toBe('POST');
    const rollupBody = captured[0].body as {
      source: string;
      rollups: Array<Record<string, unknown>>;
    };
    expect(rollupBody.source).toBe('apple_health');
    expect(rollupBody.rollups).toHaveLength(28);
    // Spot-check: first rollup carries every backend-required field.
    const first = rollupBody.rollups[0];
    expect(Object.keys(first).sort()).toEqual(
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

    // b) POST /v1/recovery/analyze
    expect(captured[1].url).toBe(`${BACKEND_URL}/v1/recovery/analyze`);
    expect(captured[1].method).toBe('POST');
    expect(captured[1].body).toEqual({ as_of: '2026-05-11' });

    // c) GET /v1/recovery/today
    expect(captured[2].url).toBe(`${BACKEND_URL}/v1/recovery/today`);
    expect(captured[2].method).toBe('GET');
    expect(captured[2].body).toBeUndefined();
  });

  it('fresh scenario maps to 프레시 / positive accent', async () => {
    installFetchSpy([
      {
        summary: { ...strainedSummary, recovery_status: 'fresh', uncertainty_level: 'low' },
        as_of: '2026-05-11',
      },
    ]);
    const today = await getRecoveryToday(session);
    const ui = getRecoveryStatusDisplay(today.summary?.recovery_status);
    expect(ui.label).toBe('고강도 가능');
    expect(ui.accent).toBe('positive');
  });

  it('null summary → 데이터 없음 muted UI (cold-start case)', async () => {
    installFetchSpy([{ summary: null, as_of: null }]);
    const today = await getRecoveryToday(session);
    expect(today.summary).toBeNull();
    const ui = getRecoveryStatusDisplay(today.summary?.recovery_status);
    expect(ui.label).toBe('데이터 없음');
    expect(ui.accent).toBe('muted');
  });

  it('large range (100 days) batches into 2 POSTs without dropping rollups', async () => {
    const responses = [
      { accepted: 90, source: 'apple_health' },
      { accepted: 10, source: 'apple_health' },
    ];
    const { captured } = installFetchSpy(responses);

    const provider = createMockProvider({ scenario: 'balanced', capturedAt: 'X' });
    const result = await syncWearableRollups(provider, session, {
      startDate: '2026-01-01',
      endDate: '2026-04-10', // 100 days
    });

    expect(result.batches).toBe(2);
    expect(result.fetched).toBe(100);
    expect(result.accepted).toBe(100);
    expect(captured).toHaveLength(2);

    const firstBody = captured[0].body as { rollups: unknown[] };
    const secondBody = captured[1].body as { rollups: unknown[] };
    expect(firstBody.rollups).toHaveLength(90);
    expect(secondBody.rollups).toHaveLength(10);
  });

  it('rollup batch order matches provider iteration (no shuffle)', () => {
    // Verifies the contract serializeRollupBatch leans on: rollups stay
    // in the order the provider returns them, so the backend's
    // (user_id, source, metric_date) unique key never sees out-of-order
    // upserts for a contiguous range.
    const provider = createMockProvider({ scenario: 'balanced', capturedAt: 'X' });
    return provider.fetchDailyRollups('2026-05-01', '2026-05-05').then((res) => {
      const batch = serializeRollupBatch(res.rollups);
      expect(batch.map((r) => r.metric_date)).toEqual([
        '2026-05-01',
        '2026-05-02',
        '2026-05-03',
        '2026-05-04',
        '2026-05-05',
      ]);
    });
  });
});
