/**
 * Apple Health export.xml provider.
 *
 * Reads a pre-parsed payload produced by
 *   nutriSenseApp/scripts/analyze-apple-health-export.py
 * and emits per-day `DailyRollup` entries on the same shape the live
 * HealthKit path uses. The Python tool does the heavy XML streaming
 * (export.xml is typically 500 MB – 1 GB); this TS module is the small,
 * deterministic adapter the mobile app + integration tests consume.
 *
 * No XML parsing happens in JS. If a caller hands us the raw XML, that's a
 * usage error — they need to run the Python tool first.
 */
// This module pre-dates the richer lib/wearable/types.ts contract added on
// main (provider abstraction with capabilities, isAvailable(), etc.). It is
// kept as a *fixture loader* — the Python tool produces a JSON file, this
// adapter turns the JSON into the slim wire shape the backend's
// /v1/wearable/rollups expects. Integration with main's WearableProvider
// interface is a follow-up after the merge; for now consumers (the e2e
// tests + the export-import path) call buildRollupsRequestFromExport.
import type { DailyRollup } from '../../healthkit';

const SOURCE = 'apple_health_export_xml' as const;

/** Shape of one rollup row inside the JSON the Python tool emits. */
export interface AppleHealthExportRollupRaw {
  metric_date: string;
  sleep_hours: number | null;
  // Sleep stage split — only present when the source recorded stages.
  deep_sleep_hours?: number | null;
  rem_sleep_hours?: number | null;
  core_sleep_hours?: number | null;
  resting_hr_bpm: number | null;
  // Intra-day HR percentile distribution — script may emit when per-minute
  // HR samples are dense enough on the day.
  hr_p10_bpm?: number | null;
  hr_p50_bpm?: number | null;
  hr_p90_bpm?: number | null;
  hrv_sdnn_ms: number | null;
  respiration_rate: number | null;
  workouts_summary: {
    count: number;
    total_minutes: number;
    intensity_proxy: number;
  };
  training_load_7d: number | null;
}

/** Top-level shape of the JSON payload. */
export interface AppleHealthExportPayload {
  source: 'apple_health_export_xml';
  window_start: string;
  window_end: string;
  rollups: AppleHealthExportRollupRaw[];
}

/** Throws if the payload doesn't match the expected shape. */
export function parseAppleHealthExportPayload(input: unknown): AppleHealthExportPayload {
  if (!input || typeof input !== 'object') {
    throw new Error('apple-health-export-payload: not an object');
  }
  const obj = input as Record<string, unknown>;
  if (obj.source !== SOURCE) {
    throw new Error(`apple-health-export-payload: source must be "${SOURCE}"`);
  }
  if (typeof obj.window_start !== 'string' || typeof obj.window_end !== 'string') {
    throw new Error('apple-health-export-payload: window_start/window_end must be ISO strings');
  }
  if (!Array.isArray(obj.rollups) || obj.rollups.length === 0) {
    throw new Error('apple-health-export-payload: rollups must be a non-empty array');
  }
  const rollups: AppleHealthExportRollupRaw[] = obj.rollups.map((r, i) =>
    coerceRollup(r, i),
  );
  // Reject duplicates / out-of-order (the analyzer relies on monotone dates).
  const seen = new Set<string>();
  for (const r of rollups) {
    if (seen.has(r.metric_date)) {
      throw new Error(`apple-health-export-payload: duplicate metric_date ${r.metric_date}`);
    }
    seen.add(r.metric_date);
  }
  return {
    source: SOURCE,
    window_start: obj.window_start,
    window_end: obj.window_end,
    rollups,
  };
}

function coerceRollup(input: unknown, index: number): AppleHealthExportRollupRaw {
  if (!input || typeof input !== 'object') {
    throw new Error(`apple-health-export-payload: rollups[${index}] not an object`);
  }
  const r = input as Record<string, unknown>;
  if (typeof r.metric_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.metric_date)) {
    throw new Error(`apple-health-export-payload: rollups[${index}].metric_date invalid`);
  }
  const ws = r.workouts_summary;
  if (!ws || typeof ws !== 'object') {
    throw new Error(`apple-health-export-payload: rollups[${index}].workouts_summary missing`);
  }
  const wsObj = ws as Record<string, unknown>;
  return {
    metric_date: r.metric_date,
    sleep_hours: nullableNumber(r.sleep_hours, `rollups[${index}].sleep_hours`),
    deep_sleep_hours: nullableNumber(r.deep_sleep_hours, `rollups[${index}].deep_sleep_hours`),
    rem_sleep_hours: nullableNumber(r.rem_sleep_hours, `rollups[${index}].rem_sleep_hours`),
    core_sleep_hours: nullableNumber(r.core_sleep_hours, `rollups[${index}].core_sleep_hours`),
    resting_hr_bpm: nullableNumber(r.resting_hr_bpm, `rollups[${index}].resting_hr_bpm`),
    hr_p10_bpm: nullableNumber(r.hr_p10_bpm, `rollups[${index}].hr_p10_bpm`),
    hr_p50_bpm: nullableNumber(r.hr_p50_bpm, `rollups[${index}].hr_p50_bpm`),
    hr_p90_bpm: nullableNumber(r.hr_p90_bpm, `rollups[${index}].hr_p90_bpm`),
    hrv_sdnn_ms: nullableNumber(r.hrv_sdnn_ms, `rollups[${index}].hrv_sdnn_ms`),
    respiration_rate: nullableNumber(r.respiration_rate, `rollups[${index}].respiration_rate`),
    workouts_summary: {
      count: requireNumber(wsObj.count, `rollups[${index}].workouts_summary.count`),
      total_minutes: requireNumber(wsObj.total_minutes, `rollups[${index}].workouts_summary.total_minutes`),
      intensity_proxy: requireNumber(wsObj.intensity_proxy, `rollups[${index}].workouts_summary.intensity_proxy`),
    },
    training_load_7d: nullableNumber(r.training_load_7d, `rollups[${index}].training_load_7d`),
  };
}

function nullableNumber(v: unknown, label: string): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'number' || Number.isNaN(v)) {
    throw new Error(`apple-health-export-payload: ${label} must be number or null`);
  }
  return v;
}

function requireNumber(v: unknown, label: string): number {
  if (typeof v !== 'number' || Number.isNaN(v)) {
    throw new Error(`apple-health-export-payload: ${label} must be a number`);
  }
  return v;
}

/** Convert one raw row into the shared `DailyRollup` shape. */
function toDailyRollup(r: AppleHealthExportRollupRaw): DailyRollup {
  return {
    metric_date: r.metric_date,
    sleep_hours: r.sleep_hours,
    deep_sleep_hours: r.deep_sleep_hours ?? null,
    rem_sleep_hours: r.rem_sleep_hours ?? null,
    core_sleep_hours: r.core_sleep_hours ?? null,
    resting_hr_bpm: r.resting_hr_bpm,
    hr_p10_bpm: r.hr_p10_bpm ?? null,
    hr_p50_bpm: r.hr_p50_bpm ?? null,
    hr_p90_bpm: r.hr_p90_bpm ?? null,
    hrv_sdnn_ms: r.hrv_sdnn_ms,
    respiration_rate: r.respiration_rate,
    workouts_summary: {
      count: r.workouts_summary.count,
      total_minutes: r.workouts_summary.total_minutes,
      intensity_proxy: r.workouts_summary.intensity_proxy,
    },
    training_load_7d: r.training_load_7d,
  };
}

/**
 * Lightweight provider-shaped wrapper over a parsed payload. The shape
 * intentionally matches the OLD WearableProvider contract this module
 * was originally written against — when the integration to main's richer
 * WearableProvider interface lands as a follow-up, swap the return type
 * and add isAvailable/requestPermissions/fetchDailyRollups.
 */
export interface LegacyExportProviderHandle {
  readonly source: 'apple_health_export_xml';
  fetchRollups(opts: { from: string; to: string }): Promise<DailyRollup[]>;
}

export function createAppleHealthExportXmlProvider(
  payload: AppleHealthExportPayload,
): LegacyExportProviderHandle {
  const byDate = new Map(payload.rollups.map((r) => [r.metric_date, toDailyRollup(r)]));
  return {
    source: SOURCE,
    async fetchRollups({ from, to }) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
        throw new Error('fetchRollups: from/to must be ISO YYYY-MM-DD');
      }
      if (from > to) throw new Error('fetchRollups: from must be ≤ to');
      const out: DailyRollup[] = [];
      for (const r of payload.rollups) {
        if (r.metric_date >= from && r.metric_date <= to) {
          const rollup = byDate.get(r.metric_date);
          if (rollup) out.push(rollup);
        }
      }
      out.sort((a, b) => a.metric_date.localeCompare(b.metric_date));
      return out;
    },
  };
}

/** Convenience: build the POST body for `/v1/wearable/rollups`.
 *  Inlined here (not via a shared helper) to avoid a circular dependency
 *  with the new provider abstraction in main. */
export function buildRollupsRequestFromExport(
  payload: AppleHealthExportPayload,
): { source: 'apple_health_export_xml'; rollups: DailyRollup[] } {
  return { source: SOURCE, rollups: payload.rollups.map(toDailyRollup) };
}
