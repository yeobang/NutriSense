/**
 * Tests for the Apple Health export.xml provider.
 *
 * Two layers:
 *   1) Pure validation tests (no fixture dependency) — confirm the
 *      `parseAppleHealthExportPayload` rejects malformed input.
 *   2) Real-fixture tests — when the gitignored 28-day fixture exists,
 *      load it and verify the provider emits the right shape and the
 *      coverage matches what the inventory pass reported. These tests
 *      degrade to .skip() when the fixture isn't present so CI without
 *      the user's export still passes.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  buildRollupsRequestFromExport,
  createAppleHealthExportXmlProvider,
  parseAppleHealthExportPayload,
  type AppleHealthExportPayload,
} from '../lib/wearable/providers/apple-health-export-xml-provider';

const FIXTURE_PATH = path.join(__dirname, 'fixtures', 'apple-health-export-28d.json');
const fixtureExists = fs.existsSync(FIXTURE_PATH);
const describeWithFixture = fixtureExists ? describe : describe.skip;

describe('parseAppleHealthExportPayload', () => {
  it('rejects non-objects', () => {
    expect(() => parseAppleHealthExportPayload(null)).toThrow(/not an object/);
    expect(() => parseAppleHealthExportPayload(42)).toThrow(/not an object/);
  });

  it('rejects wrong source', () => {
    expect(() =>
      parseAppleHealthExportPayload({
        source: 'apple_health',
        window_start: '2022-10-11',
        window_end: '2022-11-07',
        rollups: [makeRow('2022-10-11')],
      }),
    ).toThrow(/source must be/);
  });

  it('rejects empty rollups array', () => {
    expect(() =>
      parseAppleHealthExportPayload({
        source: 'apple_health_export_xml',
        window_start: '2022-10-11',
        window_end: '2022-11-07',
        rollups: [],
      }),
    ).toThrow(/non-empty/);
  });

  it('rejects duplicate metric_date', () => {
    expect(() =>
      parseAppleHealthExportPayload({
        source: 'apple_health_export_xml',
        window_start: '2022-10-11',
        window_end: '2022-10-12',
        rollups: [makeRow('2022-10-11'), makeRow('2022-10-11')],
      }),
    ).toThrow(/duplicate metric_date/);
  });

  it('accepts a minimal valid payload', () => {
    const out = parseAppleHealthExportPayload({
      source: 'apple_health_export_xml',
      window_start: '2022-10-11',
      window_end: '2022-10-12',
      rollups: [makeRow('2022-10-11'), makeRow('2022-10-12')],
    });
    expect(out.rollups).toHaveLength(2);
    expect(out.source).toBe('apple_health_export_xml');
  });

  it('coerces null biometric fields without coercing required workout counts', () => {
    const out = parseAppleHealthExportPayload({
      source: 'apple_health_export_xml',
      window_start: '2022-10-11',
      window_end: '2022-10-11',
      rollups: [
        {
          metric_date: '2022-10-11',
          sleep_hours: null,
          resting_hr_bpm: null,
          hrv_sdnn_ms: null,
          respiration_rate: null,
          workouts_summary: { count: 0, total_minutes: 0, intensity_proxy: 0 },
          training_load_7d: null,
        },
      ],
    });
    expect(out.rollups[0].sleep_hours).toBeNull();
    expect(out.rollups[0].workouts_summary.count).toBe(0);
  });
});

describe('createAppleHealthExportXmlProvider', () => {
  const payload: AppleHealthExportPayload = {
    source: 'apple_health_export_xml',
    window_start: '2022-10-11',
    window_end: '2022-10-13',
    rollups: [makeRow('2022-10-11'), makeRow('2022-10-12'), makeRow('2022-10-13')],
  };

  it('exposes the canonical source', () => {
    const p = createAppleHealthExportXmlProvider(payload);
    expect(p.source).toBe('apple_health_export_xml');
  });

  it('returns rollups within the requested window in date order', async () => {
    const p = createAppleHealthExportXmlProvider(payload);
    const rs = await p.fetchRollups({ from: '2022-10-11', to: '2022-10-13' });
    expect(rs.map((r) => r.metric_date)).toEqual([
      '2022-10-11',
      '2022-10-12',
      '2022-10-13',
    ]);
  });

  it('filters rollups outside the requested window', async () => {
    const p = createAppleHealthExportXmlProvider(payload);
    const rs = await p.fetchRollups({ from: '2022-10-12', to: '2022-10-12' });
    expect(rs).toHaveLength(1);
    expect(rs[0].metric_date).toBe('2022-10-12');
  });

  it('rejects malformed dates', async () => {
    const p = createAppleHealthExportXmlProvider(payload);
    await expect(
      p.fetchRollups({ from: '2022/10/11', to: '2022-10-13' }),
    ).rejects.toThrow(/ISO/);
    await expect(
      p.fetchRollups({ from: '2022-10-13', to: '2022-10-11' }),
    ).rejects.toThrow(/from must be/);
  });

  it('produces a request body for /v1/wearable/rollups', () => {
    const body = buildRollupsRequestFromExport(payload);
    expect(body.source).toBe('apple_health_export_xml');
    expect(body.rollups).toHaveLength(3);
    // Shape compatible with WearableDailyRollup pydantic schema:
    expect(body.rollups[0]).toEqual(
      expect.objectContaining({
        metric_date: expect.any(String),
        workouts_summary: expect.objectContaining({
          count: expect.any(Number),
          total_minutes: expect.any(Number),
          intensity_proxy: expect.any(Number),
        }),
      }),
    );
  });
});

describeWithFixture('with real Apple Health export fixture', () => {
  let payload: AppleHealthExportPayload;

  beforeAll(() => {
    const raw = JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf-8'));
    payload = parseAppleHealthExportPayload(raw);
  });

  it('covers a 28-day window', async () => {
    expect(payload.rollups).toHaveLength(28);
    expect(payload.window_start).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(payload.window_end).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('hits real-fixture sleep + RHR coverage targets', () => {
    const sleepDays = payload.rollups.filter((r) => r.sleep_hours !== null).length;
    const rhrDays = payload.rollups.filter((r) => r.resting_hr_bpm !== null).length;
    // Picked windows have ≥ 20 days of sleep + RHR coverage by design.
    expect(sleepDays).toBeGreaterThanOrEqual(20);
    expect(rhrDays).toBeGreaterThanOrEqual(20);
  });

  it('emits enriched fields when the source recorded them', () => {
    // ROI #1 + #2 — at least some days carry sleep stages and HR distribution.
    // The exact count depends on the picked window's source mix; we just
    // assert "non-zero" so this stays robust across fixtures.
    const stageDays = payload.rollups.filter(
      (r) => r.deep_sleep_hours != null || r.rem_sleep_hours != null,
    ).length;
    const hrDistDays = payload.rollups.filter(
      (r) => r.hr_p50_bpm != null,
    ).length;
    // Sum > 0 — the chosen window has at least one of these signals.
    expect(stageDays + hrDistDays).toBeGreaterThan(0);
  });

  it('biometric values fall inside sensor-plausible ranges', () => {
    for (const r of payload.rollups) {
      if (r.hrv_sdnn_ms !== null) {
        expect(r.hrv_sdnn_ms).toBeGreaterThan(5);
        expect(r.hrv_sdnn_ms).toBeLessThan(250);
      }
      if (r.resting_hr_bpm !== null) {
        expect(r.resting_hr_bpm).toBeGreaterThan(30);
        expect(r.resting_hr_bpm).toBeLessThan(120);
      }
      if (r.sleep_hours !== null) {
        expect(r.sleep_hours).toBeGreaterThan(0);
        expect(r.sleep_hours).toBeLessThan(14);
      }
      if (r.deep_sleep_hours != null) {
        expect(r.deep_sleep_hours).toBeGreaterThanOrEqual(0);
        expect(r.deep_sleep_hours).toBeLessThan(5);
      }
      if (r.hr_p10_bpm != null && r.hr_p90_bpm != null) {
        expect(r.hr_p10_bpm).toBeLessThanOrEqual(r.hr_p90_bpm);
      }
    }
  });

  it('emits a request body that survives JSON round trip', () => {
    const body = buildRollupsRequestFromExport(payload);
    const roundTripped = JSON.parse(JSON.stringify(body));
    expect(roundTripped.source).toBe('apple_health_export_xml');
    expect(roundTripped.rollups).toHaveLength(28);
    // metric_date must be ISO YYYY-MM-DD (string), not a Date instance —
    // pydantic on the backend coerces from the ISO form only.
    for (const r of roundTripped.rollups) {
      expect(typeof r.metric_date).toBe('string');
      expect(r.metric_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

function makeRow(date: string) {
  return {
    metric_date: date,
    sleep_hours: 7.5,
    resting_hr_bpm: 56,
    hrv_sdnn_ms: 32,
    respiration_rate: null,
    workouts_summary: { count: 1, total_minutes: 45, intensity_proxy: 45 },
    training_load_7d: null,
  };
}
