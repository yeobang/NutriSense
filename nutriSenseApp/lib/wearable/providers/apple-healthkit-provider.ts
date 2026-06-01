/**
 * Apple HealthKit provider — wraps the native bridge in lib/healthkit.ts
 * and adapts it to the canonical WearableProvider contract.
 *
 * Why a wrapper instead of editing lib/healthkit.ts directly:
 *   - lib/healthkit.ts exposes the slim "ScopeResult + slim DailyRollup"
 *     types that 22+ Jest suites already import. Renaming or restructuring
 *     it would break those suites without value.
 *   - This wrapper lives behind the WearableProvider interface, so when
 *     B010 lands (native HealthKit dev build) the ONLY thing that changes
 *     is the body of `requestHealthKitScopes` and `readDailyRollup` in
 *     lib/healthkit.ts. Sync, recovery UI, e2e tests stay put.
 *
 * Until B010 ships, `readDailyRollup` returns null for every signal; this
 * provider will report `isAvailable: true` on iOS but `unavailable` from
 * permission flow, and POST per-day rollups full of nulls (treated as
 * missing-data warnings by the recovery analyzer). That's the right
 * behavior — better than no provider at all.
 */
import { Platform } from 'react-native';

import {
  classifyScopeResult,
  readDailyRollup as readSlimDailyRollup,
  requestHealthKitScopes,
} from '../../healthkit';
import {
  emptyDailyRollup,
  type DailyRollup,
  type FetchRollupsResult,
  type ProviderPermissionVerdict,
  type WearableProvider,
} from '../index';

/** Iterate ISO YYYY-MM-DD days inclusive. Same as the mock provider's helper
 *  but kept local to avoid a circular import. */
function* iterDays(start: string, end: string): Generator<string> {
  const s = new Date(`${start}T00:00:00Z`);
  const e = new Date(`${end}T00:00:00Z`);
  if (s > e) return;
  for (let d = new Date(s); d <= e; d.setUTCDate(d.getUTCDate() + 1)) {
    yield d.toISOString().slice(0, 10);
  }
}

/**
 * Promote the slim HealthKit rollup (the existing lib/healthkit.ts shape)
 * into the rich canonical DailyRollup. Fields HealthKit doesn't (yet)
 * expose are left null so the recovery engine surfaces missing-data
 * warnings — never zero.
 */
function adaptSlimRollup(slim: Awaited<ReturnType<typeof readSlimDailyRollup>>): DailyRollup {
  const base = emptyDailyRollup(slim.metric_date, {
    provider: 'apple_healthkit',
    device: null,
  });
  return {
    ...base,
    sleep_hours: slim.sleep_hours,
    resting_hr_bpm: slim.resting_hr_bpm,
    hrv_sdnn_ms: slim.hrv_sdnn_ms,
    respiration_rate: slim.respiration_rate,
    workouts: {
      count: slim.workouts_summary.count,
      total_minutes: slim.workouts_summary.total_minutes,
      // Slim shape forces a number; promote 0 to null so the engine knows
      // there were no workouts (vs a real zero-intensity workout).
      intensity_proxy:
        slim.workouts_summary.count > 0 ? slim.workouts_summary.intensity_proxy : null,
    },
    training_load_7d: slim.training_load_7d,
  };
}

/**
 * Map the existing ScopeResult-based verdict ('granted' | 'partial' |
 * 'denied' | 'platform_unavailable') onto the WearableProvider verdict.
 */
function mapVerdict(
  verdict: ReturnType<typeof classifyScopeResult>,
): ProviderPermissionVerdict {
  switch (verdict) {
    case 'granted':
      return 'granted';
    case 'partial':
      return 'partial';
    case 'denied':
      return 'denied';
    case 'platform_unavailable':
      return 'unavailable';
  }
}

export function createAppleHealthKitProvider(): WearableProvider {
  return {
    info: {
      id: 'apple_healthkit',
      display_name: 'Apple Health',
      description:
        'Apple Watch + iPhone의 수면, 심박수, HRV, 운동 데이터를 읽습니다.',
      capabilities: {
        sleep_total_hours: true,
        sleep_stages: true, // HealthKit exposes stages on Apple Watch
        resting_heart_rate: true,
        heart_rate_avg: true,
        heart_rate_per_minute: true,
        hrv_sdnn: true,
        respiration_rate: true,
        workouts: true,
        active_energy: true,
        step_count: true,
        body_composition: true,
      },
    },

    async isAvailable(): Promise<boolean> {
      // Temporarily disabled: HealthKit v14 Nitro modules crash on iOS 26 + SDK 56.
      // The app launches and works without health data. Re-enable once root cause confirmed.
      return false;
    },

    async requestPermissions(): Promise<ProviderPermissionVerdict> {
      const scopes = await requestHealthKitScopes();
      return mapVerdict(classifyScopeResult(scopes));
    },

    async fetchDailyRollups(
      startDate: string,
      endDate: string,
    ): Promise<FetchRollupsResult> {
      const rollups: DailyRollup[] = [];
      for (const day of iterDays(startDate, endDate)) {
        const slim = await readSlimDailyRollup(day);
        rollups.push(adaptSlimRollup(slim));
      }
      // Once native B010 lands and we surface per-field availability per
      // day, range_warnings will populate. For now the per-rollup nulls
      // carry the missing-data signal.
      return { rollups, range_warnings: [] };
    },
  };
}
