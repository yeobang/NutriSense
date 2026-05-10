/**
 * Wearable provider abstraction.
 *
 * The mobile app talks to multiple wearable data sources over time:
 *   - HealthKit live (lib/healthkit.ts) — primary on iOS device
 *   - Apple Health export.xml — one-shot import for new users with rich
 *     history, demos, and integration tests
 *   - (future) Garmin Connect, Fitbit, etc.
 *
 * The backend contract is the same in every case: per-day rollups with a
 * shared shape (matches `WearableDailyRollup` in backend-api). Each provider
 * is responsible for producing rollups for a date range; the upload path
 * (`POST /v1/wearable/rollups`) is provider-agnostic.
 */
import type { DailyRollup } from '../healthkit';

export type WearableSource =
  | 'apple_health'
  | 'apple_health_export_xml'
  | 'garmin'
  | 'manual';

export interface WearableProvider {
  /** Stable identifier persisted alongside each rollup row. */
  readonly source: WearableSource;
  /**
   * Emit per-day rollups covering [from, to] inclusive (ISO YYYY-MM-DD).
   * Days with no data return null fields — matching the backend's
   * `missing_data_warnings` semantics.
   */
  fetchRollups(opts: { from: string; to: string }): Promise<DailyRollup[]>;
}

/**
 * Convert a list of provider rollups into the backend POST body.
 * Lives here (not in backend-api.ts) so every provider gets the same wrapper.
 */
export function toWearableRollupsRequestBody(
  source: WearableSource,
  rollups: DailyRollup[],
): { source: WearableSource; rollups: DailyRollup[] } {
  return { source, rollups };
}
