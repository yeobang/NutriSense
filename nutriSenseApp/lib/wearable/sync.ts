/**
 * Wearable sync — provider rollups → backend POST /v1/wearable/rollups.
 *
 * The mobile-side `DailyRollup` shape is richer than the backend wire shape
 * (no sleep_stages, awakenings, active/basal energy, distance, body comp on
 * the backend yet). This module translates the rich provider output to the
 * slim wire body and ships it to the backend in batches of <=90 (the route's
 * max_length constraint).
 *
 * Provider source mapping
 * -----------------------
 * The DB has CHECK (source IN ('apple_health')). Every provider we ship
 * today — apple_healthkit, apple_health_export_json/xml, mock — represents
 * Apple Health–shaped data, so all map to `'apple_health'` for now. The
 * original provider id is preserved inside each rollup's `source.provider`
 * for telemetry. Garmin support will need a migration to loosen the CHECK.
 */
import type { Session } from '@supabase/supabase-js';

import { postWearableRollups, type WearableRollupBackend } from '../backend-api';
import type { DailyRollup, WearableProvider, WearableProviderId } from './index';

export const MAX_ROLLUPS_PER_BATCH = 90;

export interface SyncResult {
  /** Total rollups handed back by the provider for the requested range. */
  fetched: number;
  /** Total rollups accepted by the backend (sum of accepted counts across batches). */
  accepted: number;
  /** How many batches were POSTed. */
  batches: number;
  /** Source string used on the wire (always 'apple_health' today). */
  source: string;
}

/**
 * Map a mobile-side WearableProviderId to the backend `source` enum value.
 * Today every provider maps to 'apple_health' (see header). Centralized here
 * so that adding Garmin in the future is a one-line change after the DB
 * CHECK is loosened.
 */
export function providerIdToBackendSource(_id: WearableProviderId): string {
  return 'apple_health';
}

/**
 * Translate a single rich DailyRollup into the slim backend wire shape.
 * Pure function — exported so tests can lock the field-by-field mapping
 * without having to reason about IO.
 */
export function serializeRollup(r: DailyRollup): WearableRollupBackend {
  return {
    metric_date: r.metric_date,
    sleep_hours: r.sleep_hours,
    resting_hr_bpm: r.resting_hr_bpm,
    hrv_sdnn_ms: r.hrv_sdnn_ms,
    respiration_rate: r.respiration_rate,
    workouts_summary: {
      count: r.workouts.count,
      total_minutes: r.workouts.total_minutes,
      // Backend pydantic default is 0.0, not null — coerce here so we never
      // 422 on an off-day rollup with no workouts.
      intensity_proxy: r.workouts.intensity_proxy ?? 0,
    },
    training_load_7d: r.training_load_7d,
  };
}

export function serializeRollupBatch(rs: DailyRollup[]): WearableRollupBackend[] {
  return rs.map(serializeRollup);
}

function chunk<T>(arr: T[], size: number): T[][] {
  if (size <= 0) throw new Error('chunk size must be > 0');
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

export interface SyncWearableRollupsOptions {
  startDate: string; // ISO YYYY-MM-DD
  endDate: string; // ISO YYYY-MM-DD
  /**
   * Optional fetch implementation, used by tests so they can assert the
   * exact request body without spinning up a backend. Defaults to the real
   * postWearableRollups via backend-api.
   */
  postImpl?: (
    body: { source: string; rollups: WearableRollupBackend[] },
    session: Session | null,
  ) => Promise<{ accepted: number; source: string }>;
}

/**
 * Pull rollups for [startDate, endDate] from the provider, translate, and
 * POST in <=90-rollup batches. Returns aggregate counts so callers can
 * surface "synced N days" feedback.
 *
 * Throws if the provider says it isn't available or permissions aren't
 * granted — callers should handle these by routing the user to the
 * permission screen rather than burying the error.
 */
export async function syncWearableRollups(
  provider: WearableProvider,
  session: Session | null,
  options: SyncWearableRollupsOptions,
): Promise<SyncResult> {
  if (!(await provider.isAvailable())) {
    throw new Error(
      `[wearable-sync] provider ${provider.info.id} is not available on this device`,
    );
  }

  const { rollups } = await provider.fetchDailyRollups(
    options.startDate,
    options.endDate,
  );
  const source = providerIdToBackendSource(provider.info.id);
  const post = options.postImpl ?? postWearableRollups;

  if (rollups.length === 0) {
    return { fetched: 0, accepted: 0, batches: 0, source };
  }

  const batches = chunk(rollups, MAX_ROLLUPS_PER_BATCH);
  let accepted = 0;
  for (const batch of batches) {
    const result = await post(
      { source, rollups: serializeRollupBatch(batch) },
      session,
    );
    accepted += result.accepted;
  }

  return {
    fetched: rollups.length,
    accepted,
    batches: batches.length,
    source,
  };
}
