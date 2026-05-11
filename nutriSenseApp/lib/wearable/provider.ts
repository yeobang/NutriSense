/**
 * Wearable provider — interface every data source implements.
 *
 * The mobile app and the recovery analyzer never branch on which provider
 * is active. They depend only on this interface. New sources (HealthKit
 * native call, Apple Health export.xml streaming parser, Garmin Connect
 * API, mock fixtures) implement `WearableProvider` and slot in.
 *
 * Reference: `docs/product/wearable-recovery-spec.md`
 */
import type {
  DailyRollup,
  MissingDataWarning,
  ProviderCapabilities,
  ProviderInfo,
  WearableProviderId,
} from './types';

/**
 * Permission verdict. Mirrors the existing HealthKit verdict so that
 * provider-specific permission flows can route through the shared screen.
 *
 *   - `granted`: every required scope is granted; full read possible.
 *   - `partial`: some required scopes missing; today's-read renders with
 *      `missing_data_warnings` and softens the language.
 *   - `denied`: user declined; recovery features hide, stack-only mode.
 *   - `unavailable`: this provider isn't usable on the current device
 *      (e.g. HealthKit on Android, JSON file not selected, etc.).
 */
export type ProviderPermissionVerdict =
  | 'granted'
  | 'partial'
  | 'denied'
  | 'unavailable';

/**
 * Result of fetching rollups for a date range. Returned together so the
 * caller sees the rollups AND any warnings that span the range (e.g. no
 * data at all on day N because the device was off the wrist).
 */
export interface FetchRollupsResult {
  /**
   * One entry per local-calendar day in `[start, end]`. Days with NO
   * provider samples at all are still emitted with all signals null and
   * `missing_data_warnings` populated — never skip days silently.
   */
  rollups: DailyRollup[];
  /** Warnings that apply to the range as a whole (e.g. missing baseline). */
  range_warnings: MissingDataWarning[];
}

/**
 * THE provider contract.
 *
 * Implementations live in `lib/wearable/providers/<id>-provider.ts`. The
 * existing `lib/healthkit.ts` will become `apple-healthkit-provider.ts`
 * in a follow-up pass; for now it stays put so the 22 jest suites that
 * import from it keep passing.
 */
export interface WearableProvider {
  /** Static metadata. Drives the UI provider-picker and the gap warnings. */
  readonly info: ProviderInfo;

  /**
   * Quick check: is this provider usable in the current environment?
   *
   * - HealthKitProvider: `Platform.OS === 'ios'` AND scopes available.
   * - HealthExportJsonProvider: returns `true` if a fixture / uploaded
   *   file is loaded.
   * - GarminApiProvider: returns `true` if OAuth tokens are valid.
   *
   * Should NEVER throw. Return false on error.
   */
  isAvailable(): Promise<boolean>;

  /**
   * Request user permission to read data.
   *
   * Providers that don't have an OS-level permission flow (JSON / Mock /
   * future Garmin OAuth) return `'granted'` once configured, or
   * `'unavailable'` if not.
   */
  requestPermissions(): Promise<ProviderPermissionVerdict>;

  /**
   * Fetch one rollup per local-calendar day in `[startDate, endDate]`.
   *
   * Both dates inclusive, ISO YYYY-MM-DD, in the user's local timezone.
   * Implementations are responsible for:
   *   - Bucketing samples into user-local days (NOT UTC).
   *   - Producing one rollup per day even when the day has no data.
   *   - Emitting `missing_data_warnings` for fields the provider can't
   *     supply (HRV from a Garmin-via-HealthKit source, sleep stages from
   *     an aggregated JSON export, etc.).
   *   - Computing `intensity_proxy` for the workouts summary.
   *
   * Rollups MUST NOT include `training_load_7d` — that's filled by the
   * recovery service after enough history accumulates.
   */
  fetchDailyRollups(
    startDate: string,
    endDate: string,
  ): Promise<FetchRollupsResult>;
}

/**
 * Helper: compare a provider's capabilities against the recovery engine's
 * required signals and emit pre-flight warnings the UI can show on the
 * connection screen.
 *
 * The engine's REQUIRED set: sleep_total_hours, resting_heart_rate.
 * The engine's RECOMMENDED set: hrv_sdnn, sleep_stages, respiration_rate.
 *
 * Returns an empty array when every required + recommended signal is
 * supported. Use this BEFORE the user taps "Connect" so we never advertise
 * a feature the provider can't deliver.
 */
export function preflightCapabilityWarnings(
  capabilities: ProviderCapabilities,
): MissingDataWarning[] {
  const warnings: MissingDataWarning[] = [];
  if (!capabilities.hrv_sdnn) {
    warnings.push({
      code: 'HRV_UNAVAILABLE_FROM_PROVIDER',
      field: 'hrv_sdnn_ms',
    });
  }
  if (!capabilities.sleep_stages) {
    warnings.push({
      code: 'SLEEP_STAGES_UNAVAILABLE_FROM_PROVIDER',
      field: 'sleep_stages',
    });
  }
  if (!capabilities.respiration_rate) {
    warnings.push({
      code: 'RESPIRATION_UNAVAILABLE_FROM_PROVIDER',
      field: 'respiration_rate',
    });
  }
  return warnings;
}

/**
 * Helper: build a fully-null rollup for a day with no data. Providers
 * call this when they know a day is empty so downstream code never has
 * to construct the boilerplate.
 */
export function emptyDailyRollup(
  metric_date: string,
  source: DailyRollup['source'],
): DailyRollup {
  return {
    metric_date,
    captured_at: new Date().toISOString(),
    source,
    sleep_hours: null,
    sleep_efficiency: null,
    sleep_stages: null,
    awakenings_count: null,
    resting_hr_bpm: null,
    avg_hr_bpm: null,
    hrv_sdnn_ms: null,
    respiration_rate: null,
    workouts: { count: 0, total_minutes: 0, intensity_proxy: null },
    active_energy_kcal: null,
    basal_energy_kcal: null,
    step_count: null,
    distance_km: null,
    flights_climbed: null,
    training_load_7d: null,
    body: { body_mass_kg: null, body_mass_index: null, body_fat_pct: null },
  };
}

/**
 * Helper for telemetry. Stable string ids so analytics dashboards don't
 * break when we add new providers.
 */
export function providerLabel(id: WearableProviderId): string {
  switch (id) {
    case 'apple_healthkit':
      return 'Apple HealthKit';
    case 'apple_health_export_json':
      return 'Apple Health (JSON export)';
    case 'apple_health_export_xml':
      return 'Apple Health (XML export)';
    case 'garmin_api':
      return 'Garmin Connect API';
    case 'mock':
      return 'Mock fixture';
  }
}
